// SPDX-License-Identifier: AGPL-3.0-only
// The app owns the window and microphone permission. The Rust executable
// remains the sole owner of the journal, recording engine and loopback API.
import AppKit
import AVFoundation
import WebKit

private struct Discovery: Decodable {
    let port: UInt16
    let token: String

    var url: URL? {
        // The engine generates 32 bytes encoded as unpadded URL-safe base64.
        guard port > 0, token.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else { return nil }
        return URL(string: "http://127.0.0.1:\(port)/#\(token)")
    }
}

private struct StartupError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

// Never pass an access token as an argument or route it through a shell.
private func engine(_ argument: String) throws -> Data {
    let process = Process(), output = Pipe(), errors = Pipe()
    process.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/hex-helper")
    process.arguments = [argument]
    process.standardInput = FileHandle.nullDevice
    process.standardOutput = output
    process.standardError = errors
    try process.run()
    let data = output.fileHandleForReading.readDataToEndOfFile()
    let log = errors.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    guard process.terminationStatus == 0 else {
        let detail = String(decoding: log.prefix(800), as: UTF8.self)
        throw StartupError(detail.isEmpty ? "The local engine could not start." : detail)
    }
    return data
}

private func connect() throws -> Discovery {
    let decoder = JSONDecoder()
    let path = try decoder.decode(String.self, from: engine("mac-window"))
    return try decoder.decode(Discovery.self, from: Data(contentsOf: URL(fileURLWithPath: path)))
}

@MainActor
private final class Studio: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate,
                            WKNavigationDelegate, WKScriptMessageHandlerWithReply, WKDownloadDelegate {
    private let smoke = CommandLine.arguments.contains("--smoke-test")
    private var port = 0
    private var mainWindow: NSWindow!
    private var view: WKWebView!
    private var popups: [NSWindow] = []
    private var warnBeforeClosing = false
    private var ready = false
    private var showingError = false
    private let spinner = NSProgressIndicator()

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenus()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        // Opening the caption panel from a keyboard shortcut can outlive
        // WebKit's user activation. The delegate admits only blank panels
        // requested by the local main frame.
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "hexDesktop")
        view = webView(configuration: config)
        mainWindow = window(for: view, popup: false)
        spinner.style = .spinning
        spinner.frame = NSRect(x: view.bounds.midX - 16, y: view.bounds.midY - 16, width: 32, height: 32)
        spinner.autoresizingMask = [.minXMargin, .maxXMargin, .minYMargin, .maxYMargin]
        view.addSubview(spinner)
        spinner.startAnimation(nil)
        NSApp.activate(ignoringOtherApps: true)
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Result { try connect() }
            DispatchQueue.main.async {
                do {
                    let info = try result.get()
                    guard let url = info.url else { throw StartupError("Invalid local engine response.") }
                    self.port = Int(info.port)
                    self.view.load(URLRequest(url: url))
                } catch {
                    self.failed(error.localizedDescription)
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 50) {
            if !self.ready { self.failed("The local desktop did not finish loading.") }
        }
    }

    private func webView(configuration: WKWebViewConfiguration) -> WKWebView {
        let page = WKWebView(frame: .zero, configuration: configuration)
        page.uiDelegate = self
        page.navigationDelegate = self
        return page
    }

    private func window(for page: WKWebView, popup: Bool, features: WKWindowFeatures? = nil) -> NSWindow {
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 840)
        let w = popup ? max(320, features?.width?.doubleValue ?? 625) : 1280
        let h = popup ? max(180, features?.height?.doubleValue ?? 340) : 840
        let bounds = NSRect(x: 0, y: 0, width: min(CGFloat(w), screen.width - 32),
                            height: min(CGFloat(h), screen.height - 64))
        let win = NSWindow(contentRect: bounds, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                           backing: .buffered, defer: false)
        win.title = popup ? "Hex Helper · Captions" : "Hex Helper"
        win.isReleasedWhenClosed = false
        win.contentView = page
        win.delegate = self
        win.contentMinSize = popup ? NSSize(width: 320, height: 180) : NSSize(width: 650, height: 460)
        win.center()
        if popup {
            win.level = .floating
            win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            popups.append(win)
        } else {
            win.setFrameAutosaveName("HexHelperMain")
        }
        win.makeKeyAndOrderFront(nil)
        return win
    }

    private func installMenus() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            bar.addItem(item)
            return submenu
        }
        let app = menu("Hex Helper")
        app.addItem(withTitle: "About Hex Helper", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Hex Helper", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Hex Helper", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = menu("File")
        let browser = file.addItem(withTitle: "Open in Default Browser", action: #selector(openBrowser), keyEquivalent: "b")
        browser.target = self
        browser.keyEquivalentModifierMask = [.command, .option]
        file.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("Edit")
        for (label, action, key) in [("Undo","undo:","z"), ("Redo","redo:","Z"), ("Cut","cut:","x"),
                                     ("Copy","copy:","c"), ("Paste","paste:","v"), ("Select All","selectAll:","a")] {
            edit.addItem(withTitle: label, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let windows = menu("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }

    @objc private func openBrowser() {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                _ = try engine("gui")
                DispatchQueue.main.async { if !self.ready { NSApp.terminate(nil) } }
            } catch {
                DispatchQueue.main.async { NSAlert(error: error).runModal() }
            }
        }
    }

    private func failed(_ detail: String) {
        if smoke {
            // Avoid writing startup URLs and fragments to CI logs.
            fputs("Desktop smoke test failed.\n", stderr)
            exit(1)
        }
        guard !showingError else { return }
        showingError = true
        spinner.stopAnimation(nil)
        let alert = NSAlert()
        alert.messageText = "Hex Helper could not open the desktop"
        alert.informativeText = detail
        alert.addButton(withTitle: "Open in Browser")
        alert.addButton(withTitle: "Quit")
        if alert.runModal() == .alertFirstButtonReturn { openBrowser() } else { NSApp.terminate(nil) }
        showingError = false
    }

    private func confirmClosing() -> Bool {
        guard warnBeforeClosing else { return true }
        let alert = NSAlert()
        alert.messageText = "Close Hex Helper?"
        alert.informativeText = "Save your draft and finish any recording first. Closing the last desktop window ends recordings started here."
        alert.addButton(withTitle: "Keep Open")
        alert.addButton(withTitle: "Close")
        if alert.runModal() == .alertSecondButtonReturn { warnBeforeClosing = false; return true }
        return false
    }

    // Exercise the real Studio button without requiring a microphone, a
    // recording, permission to automate the desktop, or a live translation.
    private func checkCaptionWindow() async {
        var stage = "open"
        do {
            for attempt in 1...2 {
                stage = "open \(attempt)"
                _ = try await view.evaluateJavaScript("document.getElementById('captions').click()")
                for _ in 0..<40 where popups.isEmpty {
                    try await Task.sleep(nanoseconds: 50_000_000)
                }
                guard popups.count == 1, let win = popups.first, win.isVisible,
                      win.level == .floating, let page = win.contentView as? WKWebView
                else { throw StartupError(stage) }
                stage = "caption layout \(attempt)"
                var displayed = false
                for _ in 0..<50 {
                    try await Task.sleep(nanoseconds: 100_000_000)
                    let result = try await page.evaluateJavaScript("""
                        !!document.querySelector('body.captionWindow .captionHead button') &&
                        !!document.querySelector('.captionSheet') &&
                        getComputedStyle(document.body).display === 'flex'
                        """)
                    if result as? Bool == true { displayed = true; break }
                }
                guard displayed else { throw StartupError(stage) }
                stage = "translation controls \(attempt)"
                let panel = try await page.evaluateJavaScript("""
                    (() => {
                      const controls = document.querySelectorAll('.captionHead button[aria-expanded]');
                      if (controls.length < 2) return false;
                      const toggle = controls[1];
                      toggle.click();
                      const shown = !!document.querySelector('.captionPanel:not([hidden]) select');
                      toggle.click();
                      return shown && document.querySelector('.captionPanel').hidden;
                    })()
                    """)
                guard panel as? Bool == true else { throw StartupError(stage) }
                stage = "close \(attempt)"
                if attempt == 1 { win.performClose(nil) }
                else { _ = try await view.evaluateJavaScript("document.getElementById('captions').click()") }
                var closed = false
                for _ in 0..<45 {
                    try await Task.sleep(nanoseconds: 100_000_000)
                    let reset = try await view.evaluateJavaScript("""
                        !document.getElementById('captions').classList.contains('on') &&
                        !document.querySelector('.captionInline') && !!document.getElementById('stage')
                        """)
                    if popups.isEmpty && reset as? Bool == true { closed = true; break }
                }
                guard closed else { throw StartupError(stage) }
            }
            print("PASS · AppKit, WKWebView and Rust desktop session")
            print("PASS · Floating captions, translation controls, native close, reopen and toggle off")
            exit(0)
        } catch {
            fputs("Failed caption window check at \(stage), native panels: \(popups.count).\n", stderr)
            exit(1)
        }
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender === mainWindow { return confirmClosing() }
        guard let page = sender.contentView as? WKWebView, popups.contains(sender) else { return true }
        // Tell the opener that the WebKit window has closed, including
        // when the user clicks the red close button or presses Command-W.
        page.evaluateJavaScript("window.close()") { [weak sender] _, _ in
            if let win = sender, win.isVisible { win.close() }
        }
        return false
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        confirmClosing() ? .terminateNow : .terminateCancel
    }
    func windowWillClose(_ notification: Notification) {
        guard let window = notification.object as? NSWindow else { return }
        if window === mainWindow {
            NSApp.terminate(nil)
        } else {
            popups.removeAll { $0 === window }
        }
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        mainWindow?.makeKeyAndOrderFront(nil)
        return true
    }

    private func local(_ origin: WKSecurityOrigin) -> Bool {
        port > 0 && origin.protocol == "http" && origin.host == "127.0.0.1" && origin.port == port
    }
    private func local(_ url: URL) -> Bool {
        port > 0 && url.scheme == "http" && url.host == "127.0.0.1" && url.port == port
            && url.user == nil && url.password == nil
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.webView === view, message.frameInfo.isMainFrame, local(message.frameInfo.securityOrigin),
              let data = message.body as? [String: Any], let action = data["action"] as? String else {
            replyHandler(nil, "Invalid desktop origin")
            return
        }
        switch action {
        case "ready":
            ready = true
            spinner.removeFromSuperview()
            replyHandler(true, nil)
            if smoke {
                DispatchQueue.main.asyncAfter(deadline: .now() + 30) { self.failed("Caption check timed out") }
                Task { @MainActor in await self.checkCaptionWindow() }
            }
        case "warn":
            warnBeforeClosing = data["active"] as? Bool ?? false
            replyHandler(true, nil)
        case "close":
            replyHandler(true, nil)
            DispatchQueue.main.async { NSApp.terminate(nil) }
        case "choose":
            let panel = NSOpenPanel()
            let directory = data["kind"] as? String == "directory"
            panel.canChooseFiles = !directory
            panel.canChooseDirectories = directory
            panel.canCreateDirectories = directory
            if let path = data["path"] as? String, path.hasPrefix("/") {
                panel.directoryURL = URL(fileURLWithPath: path, isDirectory: true)
            }
            panel.beginSheetModal(for: mainWindow) { response in
                replyHandler(["path": response == .OK ? (panel.url?.path ?? "") : ""], nil)
            }
        case "microphone":
            switch AVCaptureDevice.authorizationStatus(for: .audio) {
            case .authorized: replyHandler(true, nil)
            case .notDetermined:
                AVCaptureDevice.requestAccess(for: .audio) { allowed in
                    DispatchQueue.main.async { replyHandler(allowed, nil) }
                }
            default:
                let alert = NSAlert()
                alert.messageText = "Microphone access is off"
                alert.informativeText = "Allow Hex Helper in Privacy & Security → Microphone, then try recording again."
                alert.addButton(withTitle: "Open Settings")
                alert.addButton(withTitle: "Cancel")
                if alert.runModal() == .alertFirstButtonReturn,
                   let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone") {
                    NSWorkspace.shared.open(url)
                }
                replyHandler(false, nil)
            }
        default: replyHandler(nil, "Unknown desktop action")
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload && (local(url) || url.scheme == "blob") {
            decisionHandler(.download)
        } else if local(url) || url.absoluteString == "about:blank" {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, ["http","https"].contains(url.scheme ?? "") {
                NSWorkspace.shared.open(url)
            }
        }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard webView === view, navigationAction.targetFrame == nil,
              navigationAction.sourceFrame.isMainFrame,
              local(navigationAction.sourceFrame.securityOrigin),
              navigationAction.request.url?.absoluteString == "about:blank",
              popups.count < 3 else { return nil }
        let popup = self.webView(configuration: configuration)
        _ = window(for: popup, popup: true, features: windowFeatures)
        return popup
    }
    func webViewDidClose(_ webView: WKWebView) {
        if webView !== view { webView.window?.close() }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if webView === view && !ready && (error as NSError).code != NSURLErrorCancelled {
            failed("The local engine did not answer. Check whether another Hex Helper session is closing.")
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === view { failed("The desktop web process stopped.") } else { webView.window?.close() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "Hex Helper"
        alert.informativeText = message
        alert.addButton(withTitle: "Continue")
        alert.addButton(withTitle: "Cancel")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        let alert = NSAlert()
        alert.messageText = "Hex Helper"
        alert.informativeText = message
        alert.runModal()
        completionHandler()
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
        decisionHandler(webView === view && frame.isMainFrame && local(origin) && type == .camera ? .prompt : .deny)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.beginSheetModal(for: mainWindow) { response in completionHandler(response == .OK ? panel.urls : nil) }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for: mainWindow) { result in
            guard result == .OK, let url = panel.url else { completionHandler(nil); return }
            if FileManager.default.fileExists(atPath: url.path) {
                completionHandler(nil)
                let alert = NSAlert()
                alert.messageText = "Choose a new filename to keep the existing file."
                alert.runModal()
            } else {
                completionHandler(url)
            }
        }
    }
}

@main
private struct HexHelperApp {
    @MainActor static func main() {
        let app = NSApplication.shared
        let studio = Studio()
        app.setActivationPolicy(.regular)
        app.delegate = studio
        withExtendedLifetime(studio) { app.run() }
    }
}

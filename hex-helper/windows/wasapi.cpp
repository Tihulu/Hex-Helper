// SPDX-License-Identifier: AGPL-3.0-only
// Windows shared-mode capture. Only --capture opens an audio stream.
#define NOMINMAX
#include <windows.h>
#include <initguid.h>
#include <propkeydef.h>
#include <propsys.h>
#include <functiondiscoverykeys_devpkey.h>
#include <audioclient.h>
#include <mmdeviceapi.h>
#include <wrl/client.h>
#include <chrono>
#include <cstdio>
#include <string>
#include <string_view>
#include "pcm.h"

using Microsoft::WRL::ComPtr;
using namespace hex_audio;

namespace {
void check(HRESULT hr) {
    if (FAILED(hr)) throw hr;
}

std::string utf8(const wchar_t* value) {
    const int length = WideCharToMultiByte(CP_UTF8, 0, value, -1, nullptr, 0, nullptr, nullptr);
    if (length <= 1) return {};
    std::string result(length, '\0');
    WideCharToMultiByte(CP_UTF8, 0, value, -1, result.data(), length, nullptr, nullptr);
    result.pop_back();
    return result;
}

void describe(IMMDevice* device, EDataFlow flow, bool is_default) {
    const char* kind = flow == eRender ? "system" : "mic";
    std::string id = std::string("wasapi:") + kind;
    if (!is_default) {
        LPWSTR raw = nullptr;
        if (FAILED(device->GetId(&raw))) return;
        const auto key = utf8(raw);
        CoTaskMemFree(raw);
        if (key.empty() || key.find_first_of("\r\n\t") != std::string::npos) return;
        id += ":" + key;
    }
    std::string name;
    ComPtr<IPropertyStore> properties;
    if (SUCCEEDED(device->OpenPropertyStore(STGM_READ, &properties))) {
        PROPVARIANT value{};
        if (SUCCEEDED(properties->GetValue(PKEY_Device_FriendlyName, &value))
            && value.vt == VT_LPWSTR && value.pwszVal) {
            name = utf8(value.pwszVal);
        }
        PropVariantClear(&value);
    }
    if (name.empty()) name = flow == eRender ? "System audio" : "Microphone";
    for (auto& ch : name) {
        if (ch == '\r' || ch == '\n' || ch == '\t') ch = ' ';
    }
    std::printf("%s\t%s%s\n", id.c_str(), is_default ? "Default: " : "", name.c_str());
}

void list(IMMDeviceEnumerator* devices, EDataFlow flow) {
    ComPtr<IMMDevice> current;
    if (SUCCEEDED(devices->GetDefaultAudioEndpoint(flow, eConsole, &current))) {
        describe(current.Get(), flow, true);
    }
    ComPtr<IMMDeviceCollection> collection;
    if (FAILED(devices->EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE, &collection))) return;
    UINT count = 0;
    check(collection->GetCount(&count));
    for (UINT i = 0; i < count; ++i) {
        ComPtr<IMMDevice> item;
        if (SUCCEEDED(collection->Item(i, &item))) describe(item.Get(), flow, false);
    }
}

ComPtr<IMMDevice> select_device(IMMDeviceEnumerator* devices, std::wstring_view id,
                               EDataFlow flow) {
    const std::wstring_view prefix = flow == eRender ? L"wasapi:system" : L"wasapi:mic";
    ComPtr<IMMDevice> device;
    if (id == prefix) {
        check(devices->GetDefaultAudioEndpoint(flow, eConsole, &device));
    } else {
        if (id.substr(0, prefix.size()) != prefix || id.size() <= prefix.size() + 1
            || id[prefix.size()] != L':') throw E_INVALIDARG;
        const std::wstring key(id.substr(prefix.size() + 1));
        check(devices->GetDevice(key.c_str(), &device));
    }
    // A monitor request must never resolve to a microphone, or vice versa.
    ComPtr<IMMEndpoint> endpoint;
    check(device.As(&endpoint));
    EDataFlow actual;
    check(endpoint->GetDataFlow(&actual));
    if (actual != flow) throw E_INVALIDARG;
    return device;
}

void capture(IMMDeviceEnumerator* devices, std::wstring_view id) {
    const bool loopback = id.find(L"wasapi:system") == 0;
    auto device = select_device(devices, id, loopback ? eRender : eCapture);
    ComPtr<IAudioClient> client;
    DWORD flags = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
    if (loopback) flags |= AUDCLNT_STREAMFLAGS_LOOPBACK;
    WAVEFORMATEX format{};
    format.wFormatTag = WAVE_FORMAT_PCM;
    format.wBitsPerSample = 16;
    format.nSamplesPerSec = sample_rate;
    for (WORD channels = 1; channels <= 2; ++channels) {
        format.nChannels = channels;
        format.nBlockAlign = static_cast<WORD>(channels * sizeof(int16_t));
        format.nAvgBytesPerSec = sample_rate * format.nBlockAlign;
        check(device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr,
                               reinterpret_cast<void**>(client.ReleaseAndGetAddressOf())));
        const HRESULT hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 2000000,
                                              0, &format, nullptr);
        if (channels == 1 && hr == AUDCLNT_E_UNSUPPORTED_FORMAT) continue;
        check(hr);
        break;
    }
    ComPtr<IAudioCaptureClient> reader;
    check(client->GetService(IID_PPV_ARGS(&reader)));
    const HANDLE pipe = GetStdHandle(STD_OUTPUT_HANDLE);
    if (GetFileType(pipe) == FILE_TYPE_CHAR) throw E_INVALIDARG;
    std::vector<int16_t> pcm;
    pcm.reserve(sample_rate);
    int64_t sent = 0;
    check(client->Start());
    const auto start = std::chrono::steady_clock::now();
    for (;;) {
        pcm.clear();
        // Drain queued packets before padding or writing to a potentially slow pipe.
        while (pcm.size() < sample_rate) {
            BYTE* bytes = nullptr;
            UINT32 frames = 0;
            DWORD status = 0;
            const HRESULT hr = reader->GetBuffer(&bytes, &frames, &status, nullptr, nullptr);
            if (hr == AUDCLNT_S_BUFFER_EMPTY) break;
            check(hr);
            mono(pcm, (status & AUDCLNT_BUFFERFLAGS_SILENT) ? nullptr : bytes,
                 frames, format.nChannels);
            check(reader->ReleaseBuffer(frames));
        }
        sent += static_cast<int64_t>(pcm.size());
        const auto elapsed = std::chrono::steady_clock::now() - start;
        const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(elapsed).count();
        pcm.resize(pcm.size() + silence_due(ms, sent), 0);
        const auto* data = reinterpret_cast<const BYTE*>(pcm.data());
        DWORD remaining = static_cast<DWORD>(pcm.size() * sizeof(int16_t));
        while (remaining) {
            DWORD written = 0;
            if (!WriteFile(pipe, data, remaining, &written, nullptr) || !written) {
                client->Stop();
                return; // Reader stopped or parent exited.
            }
            data += written;
            remaining -= written;
        }
        Sleep(10);
    }
}
}  // namespace

int wmain(int argc, wchar_t** argv) {
    if (argc == 2 && std::wstring_view(argv[1]) == L"--self-test") {
        return self_test() ? 0 : 1;
    }
    const bool listing = argc == 2 && std::wstring_view(argv[1]) == L"--list";
    if (!listing && !(argc == 3 && std::wstring_view(argv[1]) == L"--capture")) return 2;
    if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 1;
    int result = 0;
    try {
        ComPtr<IMMDeviceEnumerator> devices;
        check(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                               IID_PPV_ARGS(&devices)));
        if (listing) {
            list(devices.Get(), eCapture);
            list(devices.Get(), eRender);
        } else {
            capture(devices.Get(), argv[2]);
        }
    } catch (HRESULT error) {
        std::fprintf(stderr, "WASAPI error 0x%08lX\n", static_cast<unsigned long>(error));
        result = 1;
    }
    CoUninitialize();
    return result;
}

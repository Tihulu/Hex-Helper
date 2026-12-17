// SPDX-License-Identifier: AGPL-3.0-only
//! Optional Linux GTK/WebKit window. No mandatory GTK build dependency.
use crate::common::*;
use std::ffi::{CStr, CString, c_void, c_char, c_int};
type P = *mut c_void;
type S = *const c_char;
type Callback = unsafe extern "C" fn();
const ID: &CStr = c"io.github.Tihulu.HexHelper";
struct Api {
    app_new: unsafe extern "C" fn(S,u32)->P,
    name: unsafe extern "C" fn(S),
    prgname: unsafe extern "C" fn(S),
    icon: unsafe extern "C" fn(S),
    init: unsafe extern "C" fn(P,P)->c_int,
    run: unsafe extern "C" fn(P,c_int,P)->c_int,
    unref: unsafe extern "C" fn(P),
    connect: unsafe extern "C" fn(P,S,Callback,P,P,u32)->u64,
    app_window: unsafe extern "C" fn(P)->P,
    title: unsafe extern "C" fn(P,S),
    size: unsafe extern "C" fn(P,c_int,c_int),
    add: unsafe extern "C" fn(P,P),
    show: unsafe extern "C" fn(P),
    destroy: unsafe extern "C" fn(P),
    web_new: unsafe extern "C" fn()->P,
    related: unsafe extern "C" fn(P)->P,
    load: unsafe extern "C" fn(P,S),
    action: unsafe extern "C" fn(P)->P,
    request: unsafe extern "C" fn(P)->P,
    uri: unsafe extern "C" fn(P)->S,
    ignore: unsafe extern "C" fn(P),
}
impl Api {
    fn load() -> Result<Self> {
        unsafe {
            // Keep the libraries mapped until process exit.
            for lib in [c"libgtk-3.so.0", c"libwebkit2gtk-4.1.so.0"] {
                ensure!(!libc::dlopen(lib.as_ptr(),libc::RTLD_NOW|libc::RTLD_GLOBAL).is_null(),
                    "Native desktop runtime not installed: {}",lib.to_string_lossy());
            }
            macro_rules! sym { ($n:literal) => {{
                let p=libc::dlsym(libc::RTLD_DEFAULT,concat!($n,"\0").as_ptr().cast());
                ensure!(!p.is_null(),"Native desktop symbol unavailable: {}",$n);
                std::mem::transmute(p)
            }} }
            Ok(Self{
                app_new:sym!("gtk_application_new"),name:sym!("g_set_application_name"),
                prgname:sym!("g_set_prgname"),icon:sym!("gtk_window_set_default_icon_name"),
                init:sym!("gtk_init_check"),run:sym!("g_application_run"),unref:sym!("g_object_unref"),
                connect:sym!("g_signal_connect_data"),app_window:sym!("gtk_application_window_new"),
                title:sym!("gtk_window_set_title"),size:sym!("gtk_window_set_default_size"),
                add:sym!("gtk_container_add"),show:sym!("gtk_widget_show_all"),destroy:sym!("gtk_widget_destroy"),
                web_new:sym!("webkit_web_view_new"),related:sym!("webkit_web_view_new_with_related_view"),
                load:sym!("webkit_web_view_load_uri"),
                action:sym!("webkit_navigation_policy_decision_get_navigation_action"),
                request:sym!("webkit_navigation_action_get_request"),uri:sym!("webkit_uri_request_get_uri"),
                ignore:sym!("webkit_policy_decision_ignore")
            })
        }
    }
}
struct State { api:Api, app:P, url:CString, origin:String }
fn local_uri(origin:&str,uri:&str)->bool {
    uri=="about:blank" || uri.strip_prefix(origin).is_some_and(|tail| tail.starts_with('/') || tail.is_empty())
}
unsafe extern "C" fn policy(_view:P,decision:P,kind:c_int,data:P)->c_int {
    unsafe {
        if kind!=0 && kind!=1 {return 0}
        let state=&*(data.cast::<State>());
        let a=&state.api;
        let action=(a.action)(decision);
        if action.is_null(){return 0}
        let request=(a.request)(action);
        if request.is_null(){return 0}
        let p=(a.uri)(request);
        if p.is_null(){return 0}
        let url=CStr::from_ptr(p).to_string_lossy();
        if local_uri(&state.origin,&url){return 0}
        (a.ignore)(decision);
        if url.starts_with("https://") || url.starts_with("http://") {
            let _=open_default(url.as_ref());
        }
        1
    }
}
unsafe extern "C" fn close_view(_view:P,window:P) {
    // All popup windows are owned by GTK; destroy on window.close().
    unsafe { if let Ok(api)=Api::load(){(api.destroy)(window)} }
}
unsafe fn callback<T:Copy>(f:T)->Callback {
    // Callers pass explicitly typed C function pointers matching the GTK signal.
    unsafe { std::mem::transmute_copy(&f) }
}
unsafe fn make_window(state:&State,related:P)->P {
    unsafe {
        let a=&state.api;
        let window=(a.app_window)(state.app);
        let popup=!related.is_null();
        (a.title)(window,if popup{c"Hex Helper · Captions".as_ptr()}else{c"Hex Helper".as_ptr()});
        (a.size)(window,if popup{880}else{1280},if popup{460}else{840});
        let view=if popup{(a.related)(related)}else{(a.web_new)()};
        (a.add)(window,view);
        let data=(state as *const State).cast_mut().cast();
        (a.connect)(view,c"decide-policy".as_ptr(),callback(policy as unsafe extern "C" fn(P,P,c_int,P)->c_int),data,std::ptr::null_mut(),0);
        (a.connect)(view,c"create".as_ptr(),callback(create as unsafe extern "C" fn(P,P,P)->P),data,std::ptr::null_mut(),0);
        (a.connect)(view,c"close".as_ptr(),callback(close_view as unsafe extern "C" fn(P,P)),window,std::ptr::null_mut(),0);
        (a.show)(window);
        view
    }
}
unsafe extern "C" fn create(view:P, action:P,data:P)->P {
    unsafe {
        let state=&*(data.cast::<State>());
        if !action.is_null() {
            let req=(state.api.request)(action);
            if !req.is_null() {
                let uri=(state.api.uri)(req);
                if !uri.is_null() {
                    let url=CStr::from_ptr(uri).to_string_lossy();
                    if !url.is_empty() && !local_uri(&state.origin,&url) {
                        if url.starts_with("https://") || url.starts_with("http://") { let _=open_default(url.as_ref()); }
                        return std::ptr::null_mut()
                    }
                }
            }
        }
        make_window(state,view)
    }
}
unsafe extern "C" fn activate(_app:P,data:P) {
    unsafe {
        let state=&*(data.cast::<State>());
        let view=make_window(state,std::ptr::null_mut());
        (state.api.load)(view,state.url.as_ptr())
    }
}
pub fn open(url:&str) -> Result<()> {
    let a=Api::load()?;
    unsafe {
        (a.prgname)(ID.as_ptr());
        (a.name)(c"Hex Helper".as_ptr());
        ensure!((a.init)(std::ptr::null_mut(),std::ptr::null_mut())!=0,"No native display available");
        (a.icon)(ID.as_ptr());
        let app=(a.app_new)(ID.as_ptr(),0);
        ensure!(!app.is_null(),"Could not create native app");
        let origin=url.split("/#").next().context("Invalid internal address")?.to_owned();
        let state=Box::new(State{api:a,app,url:CString::new(url)?,origin});
        (state.api.connect)(app,c"activate".as_ptr(),callback(activate as unsafe extern "C" fn(P,P)),(&*state as *const State).cast_mut().cast(),std::ptr::null_mut(),0);
        let result=(state.api.run)(app,0,std::ptr::null_mut());
        (state.api.unref)(app);
        ensure!(result==0,"Native window exited with code {result}");
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn optional_native_symbols() {
        if std::env::var_os("HEX_TEST_NATIVE").is_some() { Api::load().expect("GTK and WebKit symbols"); }
    }
    #[test] fn only_internal_origin_is_embedded(){
        let origin="http://127.0.0.1:1234";
        assert!(local_uri(origin,"http://127.0.0.1:1234/#key"));
        assert!(local_uri(origin,"about:blank"));
        assert!(!local_uri(origin,"http://127.0.0.1:12340/"));
        assert!(!local_uri(origin,"file:///etc/passwd"));
        assert!(!local_uri(origin,"https://external.test"));
    }
}

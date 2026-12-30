package com.aihub.mobile;

import android.app.Activity;
import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MuseWebView")
public class MuseWebViewPlugin extends Plugin {

    private static final String DEFAULT_URL = "https://muse.ai";

    @PluginMethod
    public void openLogin(PluginCall call) {
        String accountId = call.getString("accountId", "");
        String url = call.getString("url", DEFAULT_URL);
        if (url == null || url.trim().isEmpty()) {
            url = DEFAULT_URL;
        }

        Intent intent = new Intent(getContext(), MuseWebViewActivity.class);
        intent.putExtra(MuseWebViewActivity.EXTRA_MODE, MuseWebViewActivity.MODE_LOGIN);
        intent.putExtra(MuseWebViewActivity.EXTRA_ACCOUNT_ID, accountId);
        intent.putExtra(MuseWebViewActivity.EXTRA_URL, url);
        intent.putExtra(MuseWebViewActivity.EXTRA_TITLE, "登录 Muse 账号");

        startActivityForResult(call, intent, "handleWebViewResult");
    }

    @PluginMethod
    public void openChat(PluginCall call) {
        String accountId = call.getString("accountId", "");
        String title = call.getString("title", "Muse");
        String url = call.getString("url", DEFAULT_URL);
        String cookie = call.getString("cookie", "");

        if (url == null || url.trim().isEmpty()) {
            url = DEFAULT_URL;
        }
        if (title == null || title.trim().isEmpty()) {
            title = "Muse";
        }

        Intent intent = new Intent(getContext(), MuseWebViewActivity.class);
        intent.putExtra(MuseWebViewActivity.EXTRA_MODE, MuseWebViewActivity.MODE_CHAT);
        intent.putExtra(MuseWebViewActivity.EXTRA_ACCOUNT_ID, accountId);
        intent.putExtra(MuseWebViewActivity.EXTRA_TITLE, title);
        intent.putExtra(MuseWebViewActivity.EXTRA_URL, url);
        intent.putExtra(MuseWebViewActivity.EXTRA_COOKIE, cookie);

        startActivityForResult(call, intent, "handleWebViewResult");
    }

    @ActivityCallback
    private void handleWebViewResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        JSObject ret = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            String cookie = result.getData().getStringExtra(MuseWebViewActivity.RESULT_COOKIE);
            ret.put("ok", true);
            ret.put("cookie", cookie != null ? cookie : "");
        } else {
            ret.put("ok", false);
            ret.put("cancelled", true);
        }
        call.resolve(ret);
    }
}

package com.f7developer.grimegleam3d;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Allow 3D WebGL canvas to render edge-to-edge into display cutouts in landscape
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#F5EFE4"));

        applyOrientationSystemBars();

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (view, windowInsets) -> {
                boolean isLandscape =
                    getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
                Insets sysBars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
                Insets navBars = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars());
                Insets cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout());

                if (isLandscape) {
                    // Fullscreen edge-to-edge in landscape!
                    // Keep ONLY native Android navigation bar strip clear (policy-compliant)
                    // and pass camera cutout offsets into CSS so HUD avoids punch-hole while 3D fills 100%.
                    view.setPadding(navBars.left, 0, navBars.right, navBars.bottom);
                    float density = getResources().getDisplayMetrics().density;
                    int cutL = Math.round(Math.max(0, cutout.left - navBars.left) / density);
                    int cutR = Math.round(Math.max(0, cutout.right - navBars.right) / density);
                    pushCutoutCssVars(cutL, cutR);
                } else {
                    // Portrait: keep status bar & bottom native Android nav bar 100% clear
                    int topPad = Math.max(sysBars.top, cutout.top);
                    view.setPadding(0, topPad, 0, navBars.bottom);
                    pushCutoutCssVars(0, 0);
                }
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentRoot);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyOrientationSystemBars();
        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            ViewCompat.requestApplyInsets(contentRoot);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyOrientationSystemBars();
        }
    }

    private void applyOrientationSystemBars() {
        boolean isLandscape =
            getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller == null) return;

        controller.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        );
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);

        if (isLandscape) {
            // Hide status bar in landscape for true immersive fullscreen gaming
            controller.hide(WindowInsetsCompat.Type.statusBars());
        } else {
            controller.show(WindowInsetsCompat.Type.statusBars());
        }
    }

    private void pushCutoutCssVars(int leftDp, int rightDp) {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        String js = "document.documentElement.style.setProperty('--cutout-left','" + leftDp + "px');"
            + "document.documentElement.style.setProperty('--cutout-right','" + rightDp + "px');";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}

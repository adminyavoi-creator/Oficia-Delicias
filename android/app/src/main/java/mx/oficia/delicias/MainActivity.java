package mx.oficia.delicias;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OficiaGoogleAuthPlugin.class);
        super.onCreate(savedInstanceState);
        // Local intro starts without exposing WebView's media-play placeholder.
        getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        getBridge().getWebView().setBackgroundColor(android.graphics.Color.WHITE);
    }
}

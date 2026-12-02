package com.strateo.app

import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    /** Lecture OCR hors du fil d'interface, une image à la fois. */
    private val ocrExecutor: ExecutorService = Executors.newSingleThreadExecutor()

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Démarrage mesuré (ADR-0052) : l'application signale sa première image utilisable au système (« Fully
        // drawn » dans le journal Android, repris par les outils de mesure et les statistiques du Play Store).
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.strateo.app/startup").setMethodCallHandler { call, result ->
            if (call.method == "fullyDrawn") {
                reportFullyDrawn()
                result.success(null)
            } else {
                result.notImplemented()
            }
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.strateo.app/ocr").setMethodCallHandler { call, result ->
            if (call.method != "recognize") {
                result.notImplemented()
                return@setMethodCallHandler
            }
            val image = call.argument<ByteArray>("image")
            val dataPath = call.argument<String>("dataPath")
            // Rotation horaire (JPEG d'une page de PDF scanné, ADR-0047) ; toute autre valeur est refusée.
            val rotation = call.argument<Int>("rotation") ?: 0
            if (rotation !in Ocr.ROTATIONS) {
                result.error("unreadable", null, null)
                return@setMethodCallHandler
            }
            if (image == null || dataPath == null) {
                result.error("unreadable", null, null)
                return@setMethodCallHandler
            }
            ocrExecutor.execute {
                val outcome = runCatching { Ocr.recognize(image, dataPath, rotation) }
                runOnUiThread {
                    outcome.fold(
                        onSuccess = { result.success(it) },
                        onFailure = { result.error((it as? OcrException)?.code ?: "unreadable", null, null) },
                    )
                }
            }
        }
    }

    override fun onDestroy() {
        ocrExecutor.shutdown()
        super.onDestroy()
    }
}

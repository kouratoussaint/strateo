package com.strateo.app

import android.graphics.BitmapFactory
import com.googlecode.tesseract.android.TessBaseAPI

/** Erreur de lecture renvoyée à Dart par son code (« unreadable », « unavailable », « too_large »). */
class OcrException(val code: String) : Exception(code)

/**
 * Lecture du texte d'une image sur l'appareil (ADR-0044) : Tesseract (LSTM, français). Renvoie les lignes lues avec
 * leur confiance, leur position et le numéro de leur paragraphe ; le regroupement en paragraphes est fait en Dart,
 * comme sur le Web.
 */
object Ocr {
    /** Au-delà, l'image est refusée (mémoire) : 40 millions de pixels. */
    private const val MAX_PIXELS = 40_000_000L

    fun recognize(bytes: ByteArray, dataPath: String): List<Map<String, Any>> {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw OcrException("unreadable")
        if (bounds.outWidth.toLong() * bounds.outHeight > MAX_PIXELS) throw OcrException("too_large")
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw OcrException("unreadable")
        val api = TessBaseAPI()
        try {
            if (!api.init(dataPath, "fra", TessBaseAPI.OEM_LSTM_ONLY)) throw OcrException("unavailable")
            api.setImage(bitmap)
            api.getUTF8Text()
            val iterator = api.resultIterator ?: return emptyList()
            val line = TessBaseAPI.PageIteratorLevel.RIL_TEXTLINE
            val lines = mutableListOf<Map<String, Any>>()
            var paragraph = -1
            try {
                iterator.begin()
                do {
                    if (iterator.isAtBeginningOf(TessBaseAPI.PageIteratorLevel.RIL_PARA)) paragraph++
                    val text = iterator.getUTF8Text(line) ?: continue
                    val box = iterator.getBoundingBox(line)
                    lines.add(
                        mapOf(
                            "text" to text,
                            "confidence" to iterator.confidence(line).toDouble(),
                            "paragraph" to maxOf(paragraph, 0),
                            "x0" to box[0],
                            "y0" to box[1],
                            "x1" to box[2],
                            "y1" to box[3],
                        ),
                    )
                } while (iterator.next(line))
            } finally {
                iterator.delete()
            }
            return lines
        } finally {
            api.recycle()
            bitmap.recycle()
        }
    }
}

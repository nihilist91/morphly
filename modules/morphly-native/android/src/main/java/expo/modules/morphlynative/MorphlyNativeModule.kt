package expo.modules.morphlynative

import android.app.Activity
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val SCAN_REQUEST_CODE = 0x4D53

class MorphlyNativeModule : Module() {
  private var pendingScan: Promise? = null
  private var recognizer: TextRecognizer? = null

  private fun textRecognizer(): TextRecognizer {
    val existing = recognizer
    if (existing != null) return existing
    val created = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    recognizer = created
    return created
  }

  override fun definition() = ModuleDefinition {
    Name("MorphlyNative")

    // OCR one image (file:// or content:// uri). Runs on the modules' background queue.
    AsyncFunction("recognizeText") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "React context is not available", null)
        return@AsyncFunction
      }
      try {
        val image = InputImage.fromFilePath(context, Uri.parse(uri))
        val result = Tasks.await(textRecognizer().process(image))
        val lines = ArrayList<Map<String, Any>>()
        result.textBlocks.forEachIndexed { blockIndex, block ->
          for (line in block.lines) {
            val box = line.boundingBox ?: continue
            val words = ArrayList<Map<String, Any>>()
            for (element in line.elements) {
              val wb = element.boundingBox ?: continue
              words.add(mapOf("text" to element.text, "left" to wb.left, "right" to wb.right))
            }
            lines.add(
              mapOf(
                "text" to line.text,
                "left" to box.left,
                "top" to box.top,
                "right" to box.right,
                "bottom" to box.bottom,
                "block" to blockIndex,
                "words" to words
              )
            )
          }
        }
        // Boxes are in the upright image's pixels; report its size the same way.
        val rotated = image.rotationDegrees == 90 || image.rotationDegrees == 270
        promise.resolve(
          mapOf(
            "width" to (if (rotated) image.height else image.width),
            "height" to (if (rotated) image.width else image.height),
            "text" to result.text,
            "lines" to lines
          )
        )
      } catch (e: Exception) {
        promise.reject("ERR_OCR", e.message ?: "Text recognition failed", e)
      }
    }

    // Opens Google's document scanner. Resolves { pages: [jpeg uris], pdf: uri | null }, or null if cancelled.
    AsyncFunction("scanDocument") { pageLimit: Int, galleryImport: Boolean, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_NO_ACTIVITY", "No foreground activity", null)
        return@AsyncFunction
      }
      if (pendingScan != null) {
        promise.reject("ERR_BUSY", "A scan is already in progress", null)
        return@AsyncFunction
      }
      val builder = GmsDocumentScannerOptions.Builder()
        .setGalleryImportAllowed(galleryImport)
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG, GmsDocumentScannerOptions.RESULT_FORMAT_PDF)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
      if (pageLimit > 0) builder.setPageLimit(pageLimit)
      pendingScan = promise
      GmsDocumentScanning.getClient(builder.build())
        .getStartScanIntent(activity)
        .addOnSuccessListener { intentSender ->
          try {
            activity.startIntentSenderForResult(intentSender, SCAN_REQUEST_CODE, null, 0, 0, 0)
          } catch (e: Exception) {
            pendingScan = null
            promise.reject("ERR_SCAN", e.message ?: "Could not open the scanner", e)
          }
        }
        .addOnFailureListener { e ->
          pendingScan = null
          promise.reject("ERR_SCANNER_UNAVAILABLE", e.message ?: "Scanner unavailable", e)
        }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != SCAN_REQUEST_CODE) return@OnActivityResult
      val promise = pendingScan ?: return@OnActivityResult
      pendingScan = null
      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(null)
        return@OnActivityResult
      }
      val result = GmsDocumentScanningResult.fromActivityResultIntent(payload.data)
      if (result == null) {
        promise.resolve(null)
        return@OnActivityResult
      }
      val pages = result.pages?.map { it.imageUri.toString() } ?: emptyList()
      promise.resolve(mapOf("pages" to pages, "pdf" to result.pdf?.uri?.toString()))
    }

    OnDestroy {
      recognizer?.close()
      recognizer = null
    }
  }
}

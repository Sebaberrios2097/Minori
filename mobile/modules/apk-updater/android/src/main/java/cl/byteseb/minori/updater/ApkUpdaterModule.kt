package cl.byteseb.minori.updater

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

class ApkUpdaterModule : Module() {
  private val busy = AtomicBoolean(false)
  private val cancelled = AtomicBoolean(false)
  private val maxBytes = 300L * 1024 * 1024

  override fun definition() = ModuleDefinition {
    Name("MinoriApkUpdater")
    Events("onProgress")

    OnCreate {
      appContext.reactContext?.let { context ->
        val installed = versionCode(context.packageManager.getPackageInfo(context.packageName, 0))
        File(context.cacheDir, "minori-updates").listFiles()?.forEach { file ->
          val code = file.name.removePrefix("Minori-").removeSuffix(".apk").toLongOrNull()
          if (file.isFile && code != null && (code <= installed || System.currentTimeMillis() - file.lastModified() > 86400000)) file.delete()
        }
      }
    }

    Function("cancel") { cancelled.set(true) }

    AsyncFunction("install") { url: String, sha256: String, size: Double, version: Int, versionName: String ->
      check(busy.compareAndSet(false, true)) { "Ya hay una descarga en curso." }
      cancelled.set(false)
      try {
        val context = requireNotNull(appContext.reactContext)
        install(context, url, sha256, size.toLong(), version, versionName)
      } finally {
        busy.set(false)
      }
    }
  }

  private fun install(context: Context, url: String, sha256: String, size: Long, version: Int, versionName: String): String {
    require(url.matches(Regex("https://github\\.com/Sebaberrios2097/Minori/releases/download/android-v[0-9]+\\.[0-9]+(?:\\.[0-9]+)?/Minori\\.apk"))) { "El origen del APK no es válido." }
    require(sha256.matches(Regex("[0-9a-fA-F]{64}")) && size in 1..maxBytes) { "Los metadatos del APK no son válidos." }
    val manager = context.packageManager
    val installed = manager.getPackageInfo(context.packageName, signingFlags())
    require(version.toLong() > versionCode(installed)) { "La actualización debe tener una versión superior." }
    if (Build.VERSION.SDK_INT >= 26 && !manager.canRequestPackageInstalls()) {
      context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      return "permission"
    }

    val directory = File(context.cacheDir, "minori-updates")
    check(directory.mkdirs() || directory.isDirectory) { "No se pudo preparar la descarga." }
    directory.listFiles()?.filter { it.isFile && it.name.endsWith(".apk") }?.forEach { it.delete() }
    val file = File(directory, "Minori-$version.apk")
    var handedOff = false
    try {
      val digest = MessageDigest.getInstance("SHA-256")
      val connection = connect(URL(url))
      try {
        connection.inputStream.use { input ->
          file.outputStream().use { output ->
            val buffer = ByteArray(64 * 1024)
            var total = 0L
            var reported = -1
            while (true) {
              check(!cancelled.get()) { "Descarga cancelada." }
              val count = input.read(buffer)
              if (count < 0) break
              total += count
              require(total <= size) { "El APK supera el tamaño indicado." }
              digest.update(buffer, 0, count)
              output.write(buffer, 0, count)
              val progress = (total * 100 / size).toInt()
              if (progress != reported) {
                reported = progress
                sendEvent("onProgress", mapOf("percent" to progress))
              }
            }
            require(total == size) { "La descarga está incompleta." }
          }
        }
      } finally {
        connection.disconnect()
      }
      val hash = digest.digest().joinToString("") { "%02x".format(it) }
      require(hash.equals(sha256, ignoreCase = true)) { "El APK no coincide con su hash." }
      val archive = manager.getPackageArchiveInfo(file.absolutePath, signingFlags())
      requireNotNull(archive) { "El archivo no es un APK válido." }
      require(archive.packageName == context.packageName && versionCode(archive) == version.toLong() && archive.versionName == versionName) { "El APK no corresponde a esta versión de Minori." }
      val expectedSignatures = signatures(installed)
      require(expectedSignatures.isNotEmpty() && signatures(archive) == expectedSignatures) { "La firma del APK no coincide con la de Minori instalada." }
      check(!cancelled.get()) { "Descarga cancelada." }
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", file)
      val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
      context.startActivity(intent)
      handedOff = true
      return "installer"
    } finally {
      if (!handedOff) file.delete()
    }
  }

  private fun connect(initial: URL): HttpsURLConnection {
    var url = initial
    val hosts = setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")
    repeat(6) {
      check(!cancelled.get()) { "Descarga cancelada." }
      require(url.protocol == "https" && url.host.lowercase() in hosts && url.userInfo == null && (url.port == -1 || url.port == 443)) { "Origen de descarga no autorizado." }
      val connection = url.openConnection() as HttpsURLConnection
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 15000
      connection.readTimeout = 30000
      connection.setRequestProperty("Accept", "application/octet-stream")
      val status = connection.responseCode
      if (status == 200) return connection
      val location = connection.getHeaderField("Location")
      connection.disconnect()
      require(status in 300..399 && location != null) { "GitHub no pudo entregar el APK." }
      url = URL(url, location)
    }
    error("Demasiadas redirecciones durante la descarga.")
  }

  @Suppress("DEPRECATION")
  private fun signingFlags() = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  @Suppress("DEPRECATION")
  private fun versionCode(info: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

  @Suppress("DEPRECATION")
  private fun signatures(info: PackageInfo): Set<String> {
    val signers = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
    return signers.orEmpty().map { it.toCharsString() }.toSet()
  }
}

/**
 * Optional Zero-Login Google Drive Drop-Box for Health Coaches (Google Apps Script)
 * =================================================================================
 * Allows non-technical clients (even those without a Gmail/Google account) to deposit
 * their generated Inner Liberty Genomic Summary PDF into a Health Coach's Google Drive
 * folder in 1 click from the static web app.
 *
 * 3-Minute Setup Instructions for Health Coaches:
 * 1. Open https://script.google.com and click "New project".
 * 2. Paste this entire file into Code.gs, replacing DEFAULT_FOLDER_ID below with the ID
 *    from your Google Drive folder URL (https://drive.google.com/drive/folders/<FOLDER_ID>).
 * 3. Click "Deploy" -> "New deployment" -> Select type: "Web app":
 *      - Execute as: "Me"
 *      - Who has access: "Anyone"
 * 4. Copy the Web App URL (https://script.google.com/macros/s/.../exec) and either:
 *      - Set `appsScriptDropboxUrl` in `src/branding/branding.config.ts`, OR
 *      - Include `&dropboxUrl=<WEB_APP_URL>` in your personalized client startup link!
 */

const DEFAULT_FOLDER_ID = 'REPLACE_WITH_YOUR_GOOGLE_DRIVE_FOLDER_ID';

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Empty upload request.' });
    }

    var payload = JSON.parse(e.postData.contents);
    var folderId = payload.folderId || DEFAULT_FOLDER_ID;
    var folder = DriveApp.getFolderById(folderId);

    var safeName = String(payload.fileName || 'InnerLiberty-Genomic-Summary.pdf').replace(
      /[\\/:*?"<>|]/g,
      '-'
    );
    var decodedBytes = Utilities.base64Decode(payload.base64Data);
    var blob = Utilities.newBlob(decodedBytes, 'application/pdf', safeName);

    var file = folder.createFile(blob);
    if (payload.description) {
      file.setDescription(String(payload.description));
    }

    return jsonResponse({
      ok: true,
      fileName: file.getName(),
      fileUrl: file.getUrl(),
      folderUrl: folder.getUrl(),
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

import { describe, expect, it } from 'vitest';
import {
  buildCoachStartupUrl,
  normalizeAppsScriptDropboxUrl,
  normalizeGoogleDriveFolderInput,
  resolveCoachShareConfig,
} from '../services/googleDriveShare';

describe('Coach Google Drive URL & query parameter configuration', () => {
  it('accepts valid Google Drive folder URLs and raw folder IDs while rejecting untrusted domains', () => {
    const standard = normalizeGoogleDriveFolderInput(
      'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv?usp=sharing'
    );
    expect(standard).toEqual({
      valid: true,
      folderUrl: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv',
      folderId: '1AbCdEfGhIjKlMnOpQrStUv',
    });

    const multiUser = normalizeGoogleDriveFolderInput(
      'https://drive.google.com/drive/u/2/folders/1ZyXwVuTsRqPoNmLkJiHgFe'
    );
    expect(multiUser.folderId).toBe('1ZyXwVuTsRqPoNmLkJiHgFe');

    const rawId = normalizeGoogleDriveFolderInput('1AbCdEfGhIjKlMnOpQrStUv');
    expect(rawId.folderUrl).toBe('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv');

    const malicious = normalizeGoogleDriveFolderInput('https://evil.example.com/drive/folders/123456789012345');
    expect(malicious.valid).toBe(false);
  });

  it('validates Google Apps Script Web App dropbox URLs strictly', () => {
    expect(
      normalizeAppsScriptDropboxUrl(
        'https://script.google.com/macros/s/AKfycbx1234567890abcdef/exec'
      ).valid
    ).toBe(true);
    expect(normalizeAppsScriptDropboxUrl('https://attacker.example.com/exec').valid).toBe(false);
  });

  it('parses ?driveFolder=... and ?coachName=... startup query parameters cleanly', () => {
    const resolved = resolveCoachShareConfig(
      '?driveFolder=https%3A%2F%2Fdrive.google.com%2Fdrive%2Ffolders%2F1CoachSharedFolder999&coachName=Coach+Sarah'
    );
    expect(resolved.configuredViaQueryParam).toBe(true);
    expect(resolved.driveFolderId).toBe('1CoachSharedFolder999');
    expect(resolved.driveFolderUrl).toBe(
      'https://drive.google.com/drive/folders/1CoachSharedFolder999'
    );
    expect(resolved.coachLabel).toBe('Coach Sarah');

    const built = buildCoachStartupUrl('https://innerliberty.com/app/', {
      driveFolderUrl: resolved.driveFolderUrl,
      coachLabel: 'Coach Sarah',
    });
    expect(built).toContain('driveFolder=');
    expect(built).toContain('1CoachSharedFolder999');
    expect(built).toContain('coachName=Coach+Sarah');
  });
});

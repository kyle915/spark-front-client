/**
 * Device/browser detection + step-by-step instructions for re-enabling
 * blocked browser geolocation on BA mobile phones.
 *
 * Once a mobile browser records "Never allow" / "Block" for a site (or OS
 * Location Services is disabled for the browser app), calling
 * `navigator.geolocation.getCurrentPosition()` again silently fails with
 * `PERMISSION_DENIED` (`code === 1`) without showing a system prompt. BAs
 * need exact, browser-specific tap instructions plus a live "Test location"
 * check to confirm they unblocked it.
 */

export type LocationGuidePlatform =
  | "android_chrome"
  | "ios_safari"
  | "ios_chrome"
  | "desktop";

export type LocationGuideSpec = {
  id: LocationGuidePlatform;
  shortLabel: string;
  heading: string;
  barDiagramKind: "android_tune" | "ios_safari_aa" | "ios_settings" | "desktop_lock";
  barCaption: string;
  steps: readonly {
    title: string;
    detail: string;
  }[];
  osFallbackTitle: string;
  osFallbackDetail: string;
};

export function detectLocationGuidePlatform(
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints: number = typeof navigator !== "undefined"
    ? navigator.maxTouchPoints ?? 0
    : 0,
): LocationGuidePlatform {
  const ua = userAgent || "";
  if (/android/i.test(ua)) {
    return "android_chrome";
  }
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  if (isIos) {
    if (/CriOS|FxiOS|EdgiOS|GSA\//i.test(ua)) {
      return "ios_chrome";
    }
    return "ios_safari";
  }
  return "desktop";
}

export function isInAppWebview(
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
): boolean {
  if (!userAgent) return false;
  return /FBAN|FBAV|Instagram|Line\/|Twitter|TikTok|Snapchat|WhatsApp|;\s*wv\)/i.test(
    userAgent,
  );
}

export const LOCATION_GUIDE_SPECS: Record<
  LocationGuidePlatform,
  LocationGuideSpec
> = {
  android_chrome: {
    id: "android_chrome",
    shortLabel: "Android",
    heading: "Allow location in Android Chrome",
    barDiagramKind: "android_tune",
    barCaption:
      "Look at the top of Chrome and tap the two-slider Site Settings icon to the left of client.igniteproductions.co.",
    steps: [
      {
        title: "Tap the Site Settings icon in the address bar",
        detail:
          "Tap the two-slider icon (or lock icon) right next to the web address at the top of your screen.",
      },
      {
        title: "Open Permissions and allow Location",
        detail:
          "Tap Permissions → Location → select Allow. If you see Reset permissions, tap that too.",
      },
      {
        title: "Tap Test location below",
        detail:
          "Come right back to this popup and tap Test location now — Chrome will ask to allow location.",
      },
    ],
    osFallbackTitle: "Still blocked? Check Android Phone Settings",
    osFallbackDetail:
      "Open your phone's Settings app → Apps → Chrome → Permissions → Location → select Allow only while using the app (and make sure Use location is switched ON), then tap Test location now.",
  },
  ios_safari: {
    id: "ios_safari",
    shortLabel: "iPhone Safari",
    heading: "Allow location in iPhone Safari",
    barDiagramKind: "ios_safari_aa",
    barCaption:
      "Look at your Safari address bar (top or bottom of screen) and tap the Page Settings icon or aA.",
    steps: [
      {
        title: "Open Website Settings in Safari",
        detail:
          "Tap the Page Settings icon (or aA) in the Safari address bar, then tap Website Settings (on iOS 18+, tap ••• first if needed).",
      },
      {
        title: "Set Location to Allow",
        detail:
          "Tap Location and switch it from Deny or Ask to Allow, then tap Done.",
      },
      {
        title: "Tap Test location below",
        detail:
          "Tap Test location now below so Spark can confirm your GPS is active.",
      },
    ],
    osFallbackTitle: "Location greyed out or still blocked? Check iPhone Settings",
    osFallbackDetail:
      "Open the iPhone Settings app → Privacy & Security → Location Services → scroll to Safari Websites → select While Using the App (and switch Precise Location ON), then return here and tap Test location now.",
  },
  ios_chrome: {
    id: "ios_chrome",
    shortLabel: "iPhone Chrome",
    heading: "Allow location in Chrome on iPhone",
    barDiagramKind: "ios_settings",
    barCaption:
      "On iPhone, Chrome controls location access from the iOS Settings app.",
    steps: [
      {
        title: "Open the iPhone Settings app",
        detail:
          "Swipe up to your Home Screen, open Settings, and scroll down to Chrome (or Apps → Chrome).",
      },
      {
        title: "Switch Location to While Using the App",
        detail:
          "Tap Location → select While Using the App, and turn Precise Location ON.",
      },
      {
        title: "Return here and tap Test location",
        detail:
          "Switch back to Chrome and tap Test location now below (if prompted by Chrome, tap Allow).",
      },
    ],
    osFallbackTitle: "Still blocked inside Chrome?",
    osFallbackDetail:
      "Make sure Location Services is ON under iPhone Settings → Privacy & Security → Location Services, or tap Share → Open in Safari to check in from Safari.",
  },
  desktop: {
    id: "desktop",
    shortLabel: "Desktop",
    heading: "Allow location in your browser",
    barDiagramKind: "desktop_lock",
    barCaption:
      "Click the Tune or Lock icon on the left side of your browser's address bar.",
    steps: [
      {
        title: "Open site permissions in the address bar",
        detail:
          "Click the Tune sliders or Lock icon to the left of client.igniteproductions.co.",
      },
      {
        title: "Switch Location to Allow",
        detail:
          "Find Location in the dropdown or site settings panel and change Block to Allow.",
      },
      {
        title: "Click Test location below",
        detail:
          "Click Test location now below (or reload the page) to verify GPS access.",
      },
    ],
    osFallbackTitle: "Still blocked?",
    osFallbackDetail:
      "Check your computer's System Settings → Privacy & Security → Location Services and ensure your browser is allowed to use location.",
  },
};

export const LOCATION_GUIDE_TAB_ORDER: readonly LocationGuidePlatform[] = [
  "android_chrome",
  "ios_safari",
  "ios_chrome",
  "desktop",
];

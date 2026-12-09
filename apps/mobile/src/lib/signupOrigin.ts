export type SignupChannel =
  | 'play_store_android'
  | 'pwa_ios'
  | 'in_app_browser'
  | 'web_mobile'
  | 'web_desktop';

export interface SignupOriginMeta {
  signup_channel: SignupChannel;
  signup_source: string;
  display_mode: 'standalone' | 'browser';
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  affiliate_ref_code: string | null;
}

const UTM_STORAGE_KEY = 'acaifood_utm_v1';

/**
 * Captura parâmetros ?ref= e ?utm_* da URL atual e persiste localmente
 * para não perder o rastreio entre telas do fluxo de cadastro.
 */
export function captureUrlAttribution(): { referralCode: string | null } {
  if (typeof window === 'undefined') return { referralCode: null };
  try {
    const params = new URLSearchParams(window.location.search);
    const refParam = (params.get('ref') || params.get('codigo') || '').trim().toUpperCase();
    if (refParam) {
      document.cookie = `affiliate_ref=${encodeURIComponent(refParam)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
      try {
        localStorage.setItem('affiliate_ref', refParam);
      } catch (_e) {}
    }

    const utmSource = params.get('utm_source')?.trim() || null;
    const utmMedium = params.get('utm_medium')?.trim() || null;
    const utmCampaign = params.get('utm_campaign')?.trim() || null;
    const utmContent = params.get('utm_content')?.trim() || null;
    if (utmSource || utmMedium || utmCampaign || utmContent) {
      try {
        localStorage.setItem(
          UTM_STORAGE_KEY,
          JSON.stringify({
            utm_source: utmSource,
            utm_medium: utmMedium,
            utm_campaign: utmCampaign,
            utm_content: utmContent,
            saved_at: new Date().toISOString()
          })
        );
      } catch (_e) {}
    }

    return { referralCode: refParam || getStoredAffiliateRef() };
  } catch (_e) {
    return { referralCode: getStoredAffiliateRef() };
  }
}

export function getStoredAffiliateRef(): string | null {
  if (typeof document === 'undefined') return null;
  const cookieMatch = document.cookie.match(/(?:^|;\s*)affiliate_ref=([^;]*)/);
  if (cookieMatch?.[1]) {
    const val = decodeURIComponent(cookieMatch[1]).trim().toUpperCase();
    if (val) return val;
  }
  try {
    const ls = localStorage.getItem('affiliate_ref');
    if (ls && ls.trim()) return ls.trim().toUpperCase();
  } catch (_e) {}
  return null;
}

export function detectSignupOrigin(explicitReferralCode?: string | null): SignupOriginMeta {
  const refCode = (explicitReferralCode || getStoredAffiliateRef() || '').trim().toUpperCase() || null;

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      signup_channel: 'web_desktop',
      signup_source: refCode ? 'affiliate_link' : 'web_desktop',
      display_mode: 'browser',
      referrer_host: null,
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      utm_content: null,
      affiliate_ref_code: refCode
    };
  }

  const ua = navigator.userAgent || '';
  const ref = document.referrer || '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isStandaloneMedia =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches;
  const isIOSStandalone = Boolean((navigator as any).standalone);
  const isAndroidTwaOrApp =
    ref.startsWith('android-app://br.app.acaifood') ||
    (isAndroid && (isStandaloneMedia || /\bwv\b/i.test(ua)));
  const isInAppSocial = /Instagram|FBAN|FBAV|Musical_ly|BytedanceWebview|TikTok|WhatsApp/i.test(ua);

  let channel: SignupChannel = 'web_desktop';
  if (isAndroidTwaOrApp) {
    channel = 'play_store_android';
  } else if (isIOS && (isIOSStandalone || isStandaloneMedia)) {
    channel = 'pwa_ios';
  } else if (isInAppSocial) {
    channel = 'in_app_browser';
  } else if (isAndroid || isIOS || /Mobile/i.test(ua)) {
    channel = 'web_mobile';
  }

  let storedUtm: Record<string, string | null> = {};
  try {
    const raw = localStorage.getItem(UTM_STORAGE_KEY);
    if (raw) storedUtm = JSON.parse(raw) || {};
  } catch (_e) {}

  let referrerHost: string | null = null;
  if (ref) {
    if (ref.startsWith('android-app://')) {
      referrerHost = ref.slice(0, 80);
    } else {
      try {
        referrerHost = new URL(ref).hostname || null;
      } catch (_e) {
        referrerHost = null;
      }
    }
  }

  const utmSource = storedUtm.utm_source || null;
  const signupSource = refCode ? 'affiliate_link' : utmSource || channel;

  return {
    signup_channel: channel,
    signup_source: signupSource,
    display_mode: isStandaloneMedia || isIOSStandalone || isAndroidTwaOrApp ? 'standalone' : 'browser',
    referrer_host: referrerHost,
    utm_source: utmSource,
    utm_medium: storedUtm.utm_medium || null,
    utm_campaign: storedUtm.utm_campaign || null,
    utm_content: storedUtm.utm_content || null,
    affiliate_ref_code: refCode
  };
}

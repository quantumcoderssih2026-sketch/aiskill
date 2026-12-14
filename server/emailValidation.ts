export interface EmailValidationResult {
  valid: boolean;
  email: string;
  format_valid: boolean;
  mx_found: boolean;
  smtp_check: boolean | null;
  disposable: boolean;
  did_you_mean: string;
  score: number | null;
  source: 'mailboxlayer' | 'format_fallback';
  message: string;
  provider_warning?: string;
}

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function validateEmailAddress(rawEmail: string): Promise<EmailValidationResult> {
  const email = String(rawEmail || '').trim().toLowerCase();

  if (!EMAIL_FORMAT_REGEX.test(email)) {
    return {
      valid: false,
      email,
      format_valid: false,
      mx_found: false,
      smtp_check: null,
      disposable: false,
      did_you_mean: '',
      score: 0,
      source: 'format_fallback',
      message: 'Please enter a valid email address (e.g., student@college.edu).',
    };
  }

  const apiKey = process.env.MAILBOXLAYER_API_KEY?.trim() || '';
  if (!apiKey || apiKey === 'MY_MAILBOXLAYER_API_KEY') {
    return {
      valid: true,
      email,
      format_valid: true,
      mx_found: true,
      smtp_check: null,
      disposable: false,
      did_you_mean: '',
      score: null,
      source: 'format_fallback',
      message: 'Valid email format.',
    };
  }

  try {
    type MailboxlayerResponse = {
      success?: boolean;
      error?: { code?: number; type?: string; info?: string };
      email?: string;
      did_you_mean?: string;
      format_valid?: boolean;
      mx_found?: boolean | null;
      smtp_check?: boolean | null;
      disposable?: boolean | null;
      score?: number | null;
      status?: string;
      sub_status?: string;
      reason?: string;
    };

    const queryProvider = async (baseUrl: string) => {
      const endpoint = `${baseUrl}?access_key=${encodeURIComponent(
        apiKey
      )}&email=${encodeURIComponent(email)}&smtp=1&format=1`;
      const res = await fetch(endpoint, {
        method: 'GET',
        signal: AbortSignal.timeout(6000),
      });
      const json = (await res.json()) as MailboxlayerResponse;
      return { res, json };
    };

    let { res: response, json: data } = await queryProvider(
      'https://api.apilayer.net/mailboxlayer/api/check'
    );

    if (
      (!response.ok || data.success === false) &&
      (response.status === 401 || data?.error?.code === 101 || data?.error?.type === 'invalid_access_key')
    ) {
      ({ res: response, json: data } = await queryProvider('https://apilayer.net/api/check'));
    }

    if (!response.ok || data.success === false) {
      const warn = data?.error?.info || `Mailboxlayer HTTP ${response.status}`;
      console.warn('[Mailboxlayer] Fallback to format check:', warn);
      return {
        valid: true,
        email,
        format_valid: true,
        mx_found: true,
        smtp_check: null,
        disposable: false,
        did_you_mean: '',
        score: null,
        source: 'format_fallback',
        message: 'Valid email format.',
        provider_warning: warn,
      };
    }

    const formatValid = Boolean(data.format_valid);
    const mxFound = data.mx_found !== false;
    const smtpCheck = typeof data.smtp_check === 'boolean' ? data.smtp_check : null;
    const disposable = Boolean(data.disposable);
    const didYouMean = String(data.did_you_mean || '').trim();
    const score = typeof data.score === 'number' ? data.score : null;

    const valid = formatValid && mxFound && !disposable;

    let message = 'Email address verified via Mailboxlayer.';
    if (!formatValid) {
      message = didYouMean
        ? `Invalid email format. Did you mean ${didYouMean}?`
        : 'Email address format is invalid.';
    } else if (!mxFound) {
      message = didYouMean
        ? `Email domain cannot receive mail. Did you mean ${didYouMean}?`
        : data.reason || 'Email domain has no valid mail server (MX record not found).';
    } else if (disposable) {
      message = 'Disposable or temporary email addresses are not allowed.';
    } else if (didYouMean) {
      message = `Email domain is reachable (did you mean ${didYouMean}?).`;
    }

    return {
      valid,
      email: data.email || email,
      format_valid: formatValid,
      mx_found: mxFound,
      smtp_check: smtpCheck,
      disposable,
      did_you_mean: didYouMean,
      score,
      source: 'mailboxlayer',
      message,
    };
  } catch (err) {
    const warn = err instanceof Error ? err.message : 'Mailboxlayer request timed out';
    console.warn('[Mailboxlayer] Network fallback:', warn);
    return {
      valid: true,
      email,
      format_valid: true,
      mx_found: true,
      smtp_check: null,
      disposable: false,
      did_you_mean: '',
      score: null,
      source: 'format_fallback',
      message: 'Valid email format.',
      provider_warning: warn,
    };
  }
}

export type MailLocale = 'en' | 'de'

export type MailHttp = (
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number }>

export type MailRuntimeConfig = {
  publicBaseUrl: string
  resendApiKey: string
  mailFrom: string
  production: boolean
}

export type PasswordResetMail = {
  to: string
  resetUrl: string
  locale: MailLocale
  expiresMinutes: number
}

export type Mailer = {
  sendPasswordReset(message: PasswordResetMail): Promise<void>
  /** Same shape of work as a real send, without delivering mail. */
  pretendSend(): Promise<void>
}

const RESEND_URL = 'https://api.resend.com/emails'
const MAIL_TIMEOUT_MS = 10_000

export function readMailConfig(env: NodeJS.ProcessEnv = process.env, publicBaseUrl = ''): MailRuntimeConfig {
  return {
    publicBaseUrl,
    resendApiKey: env.RESEND_API_KEY?.trim() ?? '',
    mailFrom: env.MAIL_FROM?.trim() ?? '',
    production: env.NODE_ENV === 'production',
  }
}

export function defaultMailHttp(): MailHttp {
  return async (url, init) => {
    const request: RequestInit = {
      method: init.method,
      signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
      redirect: 'error',
    }
    if (init.headers) request.headers = init.headers
    if (init.body !== undefined) request.body = init.body
    const response = await fetch(url, request)
    return { ok: response.ok, status: response.status }
  }
}

export function passwordResetEmail(message: PasswordResetMail): { subject: string; text: string } {
  if (message.locale === 'de') {
    return {
      subject: 'Focus: Passwort zurücksetzen',
      text: [
        'Du kannst mit diesem Link ein neues Passwort für dein Focus-Konto wählen.',
        `Der Link gilt ${message.expiresMinutes} Minuten.`,
        '',
        message.resetUrl,
        '',
        'Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren.',
      ].join('\n'),
    }
  }
  return {
    subject: 'Reset your Focus password',
    text: [
      'Use this link to choose a new password for your Focus account.',
      `The link expires in ${message.expiresMinutes} minutes.`,
      '',
      message.resetUrl,
      '',
      'If you did not ask for this, you can ignore this email.',
    ].join('\n'),
  }
}

export function createMailer(config: MailRuntimeConfig, http: MailHttp = defaultMailHttp()): Mailer {
  return {
    async sendPasswordReset(message) {
      const content = passwordResetEmail(message)
      if (config.resendApiKey.length > 0 && config.mailFrom.length > 0) {
        const response = await http(RESEND_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            from: config.mailFrom,
            to: [message.to],
            subject: content.subject,
            text: content.text,
          }),
        })
        if (!response.ok) {
          console.error('password reset email was not accepted')
        }
        return
      }
      if (!config.production) {
        console.log(`password reset link: ${message.resetUrl}`)
        return
      }
      console.error('password reset email is not configured')
    },

    async pretendSend() {
      // Keep the unknown-account path from returning before a configured send
      // would have started. The HTTP reply is the same either way.
      await Promise.resolve()
    },
  }
}

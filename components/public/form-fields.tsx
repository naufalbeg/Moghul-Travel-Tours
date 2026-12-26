"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/public/i18n-provider";
import { Alert } from "@/components/ui/alert";
import { AlertCircleIcon, WhatsAppIcon } from "@/components/ui/icons";
import { checkContactField, type FormBannerCode, type FormErrorCode } from "@/lib/validation/inquiry";

// Pieces shared by the public inquiry and booking forms, so both look and
// check the same.

const SITE_KEY = process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY ?? "";

// Field borders use the darker "field" grey so the box itself is easy to see;
// the page's focus ring (app/globals.css) shows which one is active.
export const inputClass = (error?: string) =>
  `w-full rounded-lg border-[1.5px] px-4 py-3.5 text-body text-ink ${
    error ? "border-danger bg-danger-pale" : "border-field bg-white"
  }`;

export const labelClass = "mb-2 block font-bold";

export function InlineError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-2 flex items-center gap-1.5 text-meta font-bold text-danger">
      <AlertCircleIcon strokeWidth={2} className="size-[18px] shrink-0" />
      {message}
    </p>
  );
}

/** Error code → sentence in the visitor's language. */
export function useErrorText() {
  const { t } = useI18n();
  return (code?: FormErrorCode) => (code ? (t.formErrors[code] ?? t.formErrors.invalid) : undefined);
}

const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/**
 * Takes the visitor to what needs fixing after a failed send: the first
 * marked field, or the message above the form when no field is to blame.
 * Call the returned function together with setting the errors.
 */
export function useProblemFocus(formId: string) {
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt === 0) return;
    const form = document.getElementById(formId);
    const field = form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]');
    const target = field ?? form?.querySelector<HTMLElement>("[data-form-banner]");
    if (!target) return;
    target.focus({ preventScroll: true });
    // A field's label comes into view with it; tall groups start at their top.
    const label = (target as HTMLInputElement).labels?.[0];
    (label ?? target).scrollIntoView({ behavior: scrollBehavior(), block: label ? "center" : "start" });
  }, [attempt, formId]);
  return () => setAttempt((n) => n + 1);
}

/** For the "thank you" heading that replaces a sent form: moves focus (and the page) to it. */
export function useArrival<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  }, []);
  return ref;
}

/** Message above a form after a failed send. `helpUrl` = WhatsApp, offered when the form itself can't help. */
export function FormBanner({ code, helpUrl }: { code: FormBannerCode | null; helpUrl: string }) {
  const { t } = useI18n();
  if (!code) return null;
  return (
    <div data-form-banner tabIndex={-1} className="mb-6 rounded-lg">
      <Alert tone="error" title={t.formBanners[code]}>
        {code === "sendFailed" && t.formHelp.sendFailed}
      </Alert>
      {(code === "sendFailed" || code === "bookingUnavailable") && <WhatsAppHelp href={helpUrl} />}
    </div>
  );
}

function WhatsAppHelp({ href }: { href: string }) {
  const { t } = useI18n();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-wa mt-3">
      <WhatsAppIcon className="size-[22px]" />
      {t.formHelp.whatsapp}
    </a>
  );
}

type ContactKey = "fullName" | "phone" | "email";

/** Name (full width), then phone and email side by side. Place inside a 2-column grid. */
export function ContactFields({
  values,
  errors,
  onChange,
  onCheck,
  idPrefix = "",
}: {
  values: Record<ContactKey, string>;
  errors: Partial<Record<ContactKey, FormErrorCode>>;
  onChange: (key: ContactKey, value: string) => void;
  /** Result of checking a filled-in field as the visitor leaves it. */
  onCheck: (key: ContactKey, error: FormErrorCode | undefined) => void;
  /** Keeps ids unique if two forms ever share a page. */
  idPrefix?: string;
}) {
  const { t } = useI18n();
  const say = useErrorText();
  const field = (key: ContactKey) => ({
    id: `${idPrefix}${key}`,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(key, e.target.value),
    // Empty fields are left alone until sending: nobody likes being told off for tabbing past.
    onBlur: () => {
      if (values[key].trim()) onCheck(key, checkContactField(key, values[key]));
    },
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `${idPrefix}${key}-error` : undefined,
    className: inputClass(errors[key]),
  });

  return (
    <>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}fullName`} className={labelClass}>
          {t.inquiry.fullName}
        </label>
        <input {...field("fullName")} autoComplete="name" />
        <InlineError id={`${idPrefix}fullName-error`} message={say(errors.fullName)} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}phone`} className={labelClass}>
          {t.inquiry.phone}
        </label>
        <input {...field("phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="012-345 6789" />
        <InlineError id={`${idPrefix}phone-error`} message={say(errors.phone)} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}email`} className={labelClass}>
          {t.inquiry.email}
        </label>
        <input {...field("email")} type="email" autoComplete="email" placeholder={t.inquiry.emailPlaceholder} />
        <InlineError id={`${idPrefix}email-error`} message={say(errors.email)} />
      </div>
    </>
  );
}

/** How long the "I am human" box may take before the form says it isn't coming. */
const CAPTCHA_WAIT_MS = 15_000;

/** State of the "I am human" box, for a form and its <CaptchaField>. */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (status !== "loading") return;
    const timer = setTimeout(() => setStatus("failed"), CAPTCHA_WAIT_MS);
    return () => clearTimeout(timer);
  }, [status, round]);

  /** A fresh box: tokens are single-use, and a box that failed to load needs loading again. */
  const renew = () => {
    setToken(null);
    setStatus("loading");
    setRound((n) => n + 1);
  };
  /** Why the form can't be sent yet, if the box is the reason. */
  const problem: FormErrorCode | undefined = token
    ? undefined
    : ({ loading: "captchaLoading", ready: "captcha", failed: "captchaUnavailable" } as const)[status];

  return { token, setToken, status, setStatus, round, renew, problem };
}

/** The "I am human" box, in the visitor's language, or what to do when it can't load. */
export function CaptchaField({
  captcha,
  marked,
  helpUrl,
  id = "captcha-error",
}: {
  captcha: ReturnType<typeof useCaptcha>;
  /** The visitor tried to send without completing it. */
  marked: boolean;
  /** WhatsApp link offered when the box can't load. */
  helpUrl: string;
  id?: string;
}) {
  const { t, locale } = useI18n();
  const say = useErrorText();
  const { status, problem } = captcha;
  const failed = status === "failed";
  const showError = marked && problem !== undefined;
  return (
    <div
      tabIndex={-1}
      data-invalid={showError || undefined}
      role="group"
      aria-describedby={failed || showError ? id : undefined}
      className="rounded-lg"
    >
      {/* Stays mounted after a failure: a very slow box can still turn up. */}
      <div className={failed ? undefined : "min-h-[78px]"}>
        <HCaptcha
          key={captcha.round}
          sitekey={SITE_KEY}
          languageOverride={locale}
          onReady={() => captcha.setStatus("ready")}
          onVerify={(token) => captcha.setToken(token)}
          onExpire={() => captcha.setToken(null)}
          onError={(event) => {
            captcha.setToken(null);
            // Other errors come from a box that is there and can be tried again.
            if (event.startsWith("script")) captcha.setStatus("failed");
          }}
        />
      </div>
      {failed ? (
        <div className="appear rounded-lg border border-danger-line bg-danger-pale px-4 py-4">
          <div id={id}>
            <p className="font-bold text-danger">{t.formHelp.captchaTitle}</p>
            <p className="mt-1 text-meta">{t.formHelp.captchaText}</p>
          </div>
          <div className="flex flex-wrap gap-x-3">
            <button type="button" onClick={captcha.renew} className="btn btn-outline mt-3">
              {t.formHelp.retry}
            </button>
            <WhatsAppHelp href={helpUrl} />
          </div>
        </div>
      ) : (
        <InlineError id={id} message={showError ? say(problem) : undefined} />
      )}
    </div>
  );
}

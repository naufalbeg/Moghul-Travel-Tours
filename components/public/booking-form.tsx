"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { submitBooking, type SubmitBookingResult } from "@/app/(public)/packages/[slug]/actions";
import {
  CaptchaField,
  ContactFields,
  FormBanner,
  InlineError,
  inputClass,
  labelClass,
  useArrival,
  useCaptcha,
  useErrorText,
  useProblemFocus,
} from "@/components/public/form-fields";
import { useI18n } from "@/components/public/i18n-provider";
import { CheckCircleIcon, PlusIcon, ShieldIcon, WhatsAppIcon } from "@/components/ui/icons";
import { formatPrice } from "@/lib/format";
import { fmt } from "@/lib/i18n/config";
import { isAdultPrice } from "@/lib/package-prices";
import { whatsappHref } from "@/lib/site-content";
import { MAX_PAX_PER_OPTION, validateBooking, type BookingErrors } from "@/lib/validation/booking";
import type { FormBannerCode } from "@/lib/validation/inquiry";

export type BookingDeparture = { date: string; label: string; availability: "OPEN" | "ALMOST_FULL" | "FULL" };
/** One price the customer can pick travellers for, e.g. Dewasa, Bilik Twin. */
export type BookingOption = { key: string; label: string; hint: string | null; amount: number };
type BookingLine = BookingOption & { count: number };

const stepButton =
  "flex size-12 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-field bg-white text-price font-bold text-primary-dark transition-colors duration-150 ease-smooth hover:bg-canvas active:translate-y-px disabled:border-line disabled:text-line disabled:hover:bg-white";

/**
 * "Borang Tempahan" at the bottom of a package page (like jomventures.my):
 * contact details, departure date, how many travellers per price, a running
 * estimated total, notes. Sends a booking request — the team confirms the
 * place and payment with the customer afterwards.
 */
export function BookingForm({
  slug,
  title,
  departures,
  options,
  whatsapp,
}: {
  slug: string;
  title: string;
  departures: BookingDeparture[];
  options: BookingOption[];
  whatsapp: string;
}) {
  const { t } = useI18n();
  const text = t.booking;
  const say = useErrorText();
  const open = departures.filter((d) => d.availability !== "FULL");

  const [contact, setContact] = useState({ fullName: "", phone: "", email: "" });
  // One open date? Pick it — one less step.
  const [departureDate, setDepartureDate] = useState(open.length === 1 ? open[0].date : "");
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(options.map((o) => [o.key, 0])),
  );
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<BookingErrors>({});
  const [banner, setBanner] = useState<FormBannerCode | null>(null);
  const [sent, setSent] = useState<{ name: string; date: string; lines: BookingLine[] } | null>(null);
  const [pending, startTransition] = useTransition();
  const captcha = useCaptcha();
  const goToProblem = useProblemFocus("booking-form");
  const helpUrl = whatsappHref({ whatsapp }, fmt(text.whatsappTrouble, { package: title }));

  // Most bookings are adults only, so two or more child / infant prices wait
  // behind one button. A single one is shorter than the button's detour.
  const extras = options.filter((o) => !isAdultPrice(o.key));
  const foldable = extras.length > 1 && extras.length < options.length;
  const [showExtras, setShowExtras] = useState(false);
  const firstExtra = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (showExtras) firstExtra.current?.focus();
  }, [showExtras]);

  const setCount = (key: string, value: number) => {
    setCounts((c) => ({ ...c, [key]: Math.min(MAX_PAX_PER_OPTION, Math.max(0, Math.trunc(value) || 0)) }));
    setErrors((e) => ({ ...e, travellers: undefined }));
  };

  const lines: BookingLine[] = options.filter((o) => counts[o.key] > 0).map((o) => ({ ...o, count: counts[o.key] }));

  function fail(found: BookingErrors, message: FormBannerCode) {
    setErrors(found);
    setBanner(message);
    goToProblem();
  }

  function submit() {
    const input = { ...contact, departureDate, travellers: counts, message };
    const check = validateBooking(input);
    const found: BookingErrors = check.ok ? {} : { ...check.errors };
    if (captcha.problem) found.captcha = captcha.problem;
    if (Object.keys(found).length) return fail(found, "checkFields");

    startTransition(async () => {
      let result: SubmitBookingResult;
      try {
        result = await submitBooking(slug, input, captcha.token);
      } catch {
        // No answer: the connection dropped or the server failed. Without this
        // the page is replaced by an error screen and everything typed is lost.
        result = { ok: false, message: "sendFailed" };
      }
      if (result.ok) {
        const date = departures.find((d) => d.date === departureDate)?.label ?? departureDate;
        setSent({ name: contact.fullName.trim(), date, lines });
        return;
      }
      captcha.renew();
      fail(result.errors ?? {}, result.message);
    });
  }

  if (sent) return <BookingSent {...sent} title={title} whatsapp={whatsapp} />;

  return (
    <form
      id="booking-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="border-t-2 border-primary-dark pt-7"
    >
      <FormBanner code={banner} helpUrl={helpUrl} />

      <div className="grid gap-5 sm:grid-cols-2">
        <h3 className="text-lead tracking-[-0.01em] text-primary-dark sm:col-span-2">{text.yourDetails}</h3>
        <ContactFields
          idPrefix="booking-"
          values={contact}
          errors={errors}
          onChange={(key, value) => {
            setContact((c) => ({ ...c, [key]: value }));
            setErrors((e) => ({ ...e, [key]: undefined }));
          }}
          onCheck={(key, error) => setErrors((e) => ({ ...e, [key]: error }))}
        />

        <h3 className="mt-4 text-lead tracking-[-0.01em] text-primary-dark sm:col-span-2">
          {text.yourTrip}
        </h3>
        <div className="sm:col-span-2">
          <label htmlFor="booking-departure" className={labelClass}>
            {text.departure}
          </label>
          <select
            id="booking-departure"
            value={departureDate}
            onChange={(e) => {
              setDepartureDate(e.target.value);
              setErrors((x) => ({ ...x, departureDate: undefined }));
            }}
            aria-invalid={Boolean(errors.departureDate)}
            aria-describedby={errors.departureDate ? "booking-departure-error" : undefined}
            className={inputClass(errors.departureDate)}
          >
            <option value="">{text.chooseDeparture}</option>
            {departures.map((d) => (
              <option key={d.date} value={d.date} disabled={d.availability === "FULL"}>
                {d.label}
                {d.availability === "ALMOST_FULL" && ` (${text.almostFull})`}
                {d.availability === "FULL" && ` (${text.full})`}
              </option>
            ))}
          </select>
          <InlineError id="booking-departure-error" message={say(errors.departureDate)} />
        </div>

        <fieldset
          tabIndex={-1}
          data-invalid={errors.travellers ? true : undefined}
          className="rounded-lg sm:col-span-2"
          aria-describedby={errors.travellers ? "booking-travellers-error" : undefined}
        >
          <legend className="mb-1 font-bold">{text.travellers}</legend>
          <p className="text-meta text-muted">{text.travellersHint}</p>
          {/* Above the list: below it, a phone would show the red box but not the reason. */}
          <InlineError id="booking-travellers-error" message={say(errors.travellers)} />
          <ul
            className={`mt-2 divide-y divide-line rounded-lg border-[1.5px] px-4 ${
              errors.travellers ? "border-danger bg-danger-pale" : "border-field"
            }`}
          >
            {options
              .filter((o) => !foldable || showExtras || isAdultPrice(o.key))
              .map((o) => (
                <TravellerRow
                  key={o.key}
                  option={o}
                  count={counts[o.key]}
                  onCount={(value) => setCount(o.key, value)}
                  increaseRef={o.key === extras[0]?.key ? firstExtra : undefined}
                />
              ))}
            {foldable && !showExtras && (
              <li className="py-2">
                <button
                  type="button"
                  onClick={() => setShowExtras(true)}
                  className="flex min-h-12 w-full items-center gap-2.5 rounded-lg text-left font-bold text-primary hover:text-primary-dark"
                >
                  <PlusIcon className="size-5 shrink-0" />
                  {extras.some((o) => o.key === "INFANT") ? text.addChildrenOrInfants : text.addChildren}
                </button>
              </li>
            )}
          </ul>
          {/* Always on the page, so screen readers hear the first total too. */}
          <div aria-live="polite">
            {lines.length > 0 && (
              <div className="mt-5">
                <BookingSummary lines={lines} />
              </div>
            )}
          </div>
        </fieldset>

        <div className="sm:col-span-2">
          <label htmlFor="booking-message" className={labelClass}>
            {text.notes} <span className="font-normal text-muted">{t.inquiry.optional}</span>
          </label>
          <textarea
            id="booking-message"
            rows={3}
            placeholder={text.notesPlaceholder}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              setErrors((x) => ({ ...x, message: undefined }));
            }}
            aria-invalid={Boolean(errors.message)}
            aria-describedby={errors.message ? "booking-message-error" : undefined}
            className={`${inputClass(errors.message)} resize-y leading-relaxed`}
          />
          <InlineError id="booking-message-error" message={say(errors.message)} />
        </div>

        <div className="sm:col-span-2">
          <CaptchaField
            id="booking-captcha-error"
            captcha={captcha}
            marked={Boolean(errors.captcha)}
            helpUrl={helpUrl}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className="btn btn-accent btn-lg mt-7 w-full sm:w-auto sm:min-w-64"
      >
        {pending && <span className="spinner" aria-hidden="true" />}
        {pending ? text.sending : text.submit}
      </button>
      <p className="mt-4 flex items-start gap-2 text-meta font-bold text-primary-dark">
        <ShieldIcon strokeWidth={2} className="mt-0.5 size-5 shrink-0 text-whatsapp" />
        {text.noPayment}
      </p>
      <p className="mt-2 text-fine text-muted">
        {text.privacy}{" "}
        <Link href="/privacy" className="text-link font-normal">
          {t.inquiry.privacyLink}
        </Link>
      </p>
    </form>
  );
}

/** One price with its − count + control. */
function TravellerRow({
  option,
  count,
  onCount,
  increaseRef,
}: {
  option: BookingOption;
  count: number;
  onCount: (value: number) => void;
  increaseRef?: React.Ref<HTMLButtonElement>;
}) {
  const { t } = useI18n();
  const text = t.booking;
  const full = count >= MAX_PAX_PER_OPTION;
  const noteId = `booking-max-${option.key}`;
  return (
    <li className="py-3.5">
      {/* Phones: counter on its own line under the label, so the label isn't squeezed. */}
      <div className="flex flex-col gap-2.5 min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between min-[480px]:gap-3">
        <div className="min-w-0">
          <p className="font-bold">{option.label}</p>
          <p className="text-meta text-muted">
            {fmt(text.perPerson, { price: formatPrice(option.amount) })}
            {option.hint && ` · ${option.hint}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onCount(count - 1)}
            disabled={count === 0}
            aria-label={fmt(text.decrease, { option: option.label })}
            className={stepButton}
          >
            −
          </button>
          {/* A text field with the number keypad: type="number" keeps "02" and adds its own small arrows. */}
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            value={count}
            onChange={(e) => onCount(Number(e.target.value.replace(/\D/g, "")))}
            onFocus={(e) => e.target.select()}
            aria-label={option.label}
            aria-describedby={full ? noteId : undefined}
            className="h-12 w-14 rounded-lg border-[1.5px] border-field bg-white text-center text-lead font-bold text-ink tabular-nums"
          />
          <button
            ref={increaseRef}
            type="button"
            onClick={() => onCount(count + 1)}
            disabled={full}
            aria-label={fmt(text.increase, { option: option.label })}
            className={stepButton}
          >
            +
          </button>
        </div>
      </div>
      {full && (
        <p id={noteId} role="status" className="mt-2 text-meta font-bold text-primary-dark">
          {fmt(text.maxPerType, { max: MAX_PAX_PER_OPTION })}
        </p>
      )}
    </li>
  );
}

/** Travellers, what each costs, and the estimated total. */
function BookingSummary({ lines }: { lines: BookingLine[] }) {
  const { t } = useI18n();
  const text = t.booking;
  const total = lines.reduce((sum, l) => sum + l.count * l.amount, 0);
  return (
    <div className="rounded-lg bg-primary-pale px-4 py-4">
      <ul className="space-y-1.5 text-meta">
        {lines.map((l) => (
          <li key={l.key} className="flex justify-between gap-4">
            <span>
              {fmt(text.line, { n: l.count, option: l.label })}{" "}
              <span className="text-muted">({formatPrice(l.amount)})</span>
            </span>
            <span className="font-bold whitespace-nowrap tabular-nums">{formatPrice(l.count * l.amount)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-baseline justify-between gap-4 border-t border-primary/20 pt-3 font-bold text-primary-dark">
        <span>{text.total}</span>
        <span className="text-price font-extrabold whitespace-nowrap tabular-nums">{formatPrice(total)}</span>
      </p>
      <p className="mt-1 text-fine text-muted">{text.estimateNote}</p>
    </div>
  );
}

/** Replaces the form once the request is in: what was asked for, and WhatsApp to speed it up. */
function BookingSent({
  name,
  date,
  lines,
  title,
  whatsapp,
}: {
  name: string;
  date: string;
  lines: BookingLine[];
  title: string;
  whatsapp: string;
}) {
  const { t } = useI18n();
  const text = t.booking;
  const heading = useArrival<HTMLHeadingElement>();
  const travellers = lines.map((l) => fmt(text.line, { n: l.count, option: l.label })).join(", ");
  return (
    <div className="appear rounded-xl border border-line bg-white px-6 py-10 sm:px-10">
      <CheckCircleIcon className="mb-4 size-14 text-success" />
      <h3 ref={heading} tabIndex={-1} className="mb-2 rounded-lg text-display font-extrabold text-primary-dark">
        {fmt(text.thanks, { name })}
      </h3>
      <p className="mb-6 max-w-[56ch] text-muted">{fmt(text.received, { package: title, date })}</p>
      <BookingSummary lines={lines} />
      <a
        href={whatsappHref({ whatsapp }, fmt(text.whatsappMessage, { package: title, date, travellers }))}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-wa mt-7"
      >
        <WhatsAppIcon className="size-[22px]" />
        {text.whatsapp}
      </a>
    </div>
  );
}

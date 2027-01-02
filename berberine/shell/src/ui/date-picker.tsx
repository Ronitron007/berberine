import { pageLocale } from "@ui-sdk/core";
import { datePattern, formatDate } from "@ui-sdk/react/date";
import {
  CalendarDay,
  type CalendarDayState,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker as DatePickerRoot,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
  createDatePickerController,
} from "@ui-sdk/react/date-picker";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { clsx } from "clsx";

import { buttonVariants } from "./button.tsx";
import { usePopupPlace } from "./skin-size.ts";

export type DatePickerProps = {
  /** The label. It is also the accessible name. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /** The first day that a person can give, as `YYYY-MM-DD`. */
  min?: string;
  /** The last day that a person can give, as `YYYY-MM-DD`. */
  max?: string;
  help?: string;
  /** What is wrong with the date. The field then shows as invalid. Text that is not a date shows its own message. */
  error?: string | undefined;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
} & (
  | {
    range?: false;
    /** The date as `YYYY-MM-DD`, with no time and no time zone. `null` is no date. Any other text shows an empty field. */
    value: string | null;
    /** Runs when a person picks a day, and on Enter or when the focus leaves after typing. An empty field gives `null`. */
    onValueChange: (value: string | null) => void;
  }
  | {
    /** Two fields, for the first and the last day. */
    range: true;
    /** The first and the last day as `YYYY-MM-DD`, with no time and no time zone. `null` is no range. */
    value: readonly [start: string, end: string] | null;
    /**
     * Runs when both days are there. When a person empties one field, it gives `null` until both days are there again. The
     * other field can go empty too, because `null` has no day to show.
     */
    onValueChange: (value: [start: string, end: string] | null) => void;
  }
);

const INPUT = clsx(
  "h-(--brne-field-height,--spacing(8)) w-full min-w-0 flex-1 rounded-md brne-well px-2 brne-text-field tabular-nums transition-[border-color,opacity] placeholder:text-muted-foreground",
  "focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus",
  "disabled:cursor-not-allowed disabled:opacity-(--brne-fade,45%)",
);
const DAY = "h-[max(--spacing(6),24px)] w-7.5 cursor-default p-0 align-middle data-today:font-bold data-today:underline data-today:underline-offset-2 data-disabled:pointer-events-none data-disabled:opacity-(--brne-fade,45%) focus-visible:outline-(length:--brne-focus-width,2px)";
const DAY_LOOK = {
  open: "rounded-sm border border-transparent brne-flat data-preview:bg-primary/25 data-outside:text-muted-foreground focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus",
  between: "border border-transparent bg-primary/25 data-outside:text-muted-foreground focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus",
  picked: "rounded-sm brne-note brne-tone-accent focus-visible:-outline-offset-[calc(var(--brne-focus-width,2px)+2px)] focus-visible:outline-current",
};
const MONTH_BUTTON = buttonVariants({ variant: "ghost", size: "icon-xs" });

function dayClass({ selected, inRange, rangeStart, rangeEnd }: CalendarDayState): string {
  const between = inRange && !rangeStart && !rangeEnd;
  return clsx(DAY, DAY_LOOK[between ? "between" : selected ? "picked" : "open"]);
}

/** What a person can type, in the order of the language of the page, such as "Type a day as MM/DD/YYYY, from 10/05/2026." */
function rule(locale: string | undefined, range: boolean, min: string | undefined, max: string | undefined): string {
  const day = (date: string) => formatDate(date, locale, { year: "numeric", month: "2-digit", day: "2-digit" });
  return [
    `Type ${range ? "two days" : "a day"} as ${datePattern(locale).placeholder}`,
    range ? ", the first day first" : "",
    min === undefined ? "" : `, from ${day(min)}`,
    max === undefined ? "" : `${min === undefined ? "," : ""} to ${day(max)}`,
    ".",
  ].join("");
}

/** The popup with one month. Its rows are low, so six weeks fit in a window of 300 points. */
function Month({ label }: { label: string }) {
  const place = usePopupPlace();
  return (
    <DatePickerContent
      aria-label={label}
      {...place}
      className="m-0 flex max-h-(--available-height) max-w-[calc(100vw-1rem)] flex-col gap-1 overflow-y-auto rounded-md brne-overlay brne-enter [--brne-pad:var(--brne-popup-ends,--spacing(2))_var(--brne-popup-side,--spacing(2))_var(--brne-popup-bottom,var(--brne-popup-ends,--spacing(2)))] p-(--brne-pad)"
      data-brne="date-picker-content"
    >
      <div className="flex items-center justify-between gap-2">
        <CalendarPrevious className={MONTH_BUTTON}><ChevronLeftIcon aria-hidden="true" /></CalendarPrevious>
        <CalendarHeading className="m-0 brne-text-heading" />
        <CalendarNext className={MONTH_BUTTON}><ChevronRightIcon aria-hidden="true" /></CalendarNext>
      </div>
      <CalendarGrid className="mx-auto border-separate border-spacing-0 text-center text-xs tabular-nums">
        <CalendarWeekdays>{(index) => <CalendarWeekday index={index} className="h-4 text-[10px] font-normal text-muted-foreground" />}</CalendarWeekdays>
        <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} className={dayClass} data-brne="date-picker-day" />}</CalendarWeeks>
      </CalendarGrid>
    </DatePickerContent>
  );
}

/**
 * A field with a calendar, for one date or a range. It shows and reads dates in the order of the language of the computer, and it also reads
 * `YYYY-MM-DD`. It has no time of day, and it can not take several separate days.
 * @match-words date picker, calendar input, pick a date, date field
 * @match-rule tag=input + type=date
 * @program later: programs.controls
 */
function DatePicker({ label, hideLabel = false, min, max, help, error, disabled = false, className, ...choice }: DatePickerProps) {
  const locale = pageLocale();
  const labelId = useId();
  const firstId = useId();
  const problemId = useId();
  const range = choice.range === true;
  const invalid = error !== undefined && error !== "";
  const held = choice.value !== null;
  const [controller] = useState(createDatePickerController);
  const [emptied, setEmptied] = useState(0);
  useEffect(() => {
    if (emptied > 0 && held) controller.clear();
  }, [controller, emptied, held]);
  return (
    <Field invalid={invalid} disabled={disabled} className={clsx("brne-labels max-w-(--brne-field-most,none) min-w-0 gap-(--brne-field-gap,--spacing(1))", className)} data-brne="date-picker">
      <FieldLabel id={labelId} className={hideLabel ? "sr-only" : "brne-text-label text-muted-foreground data-disabled:opacity-(--brne-fade,45%)"}>{label}</FieldLabel>
      <DatePickerRoot
        mode={range ? "range" : "single"}
        value={choice.value === null || typeof choice.value === "string" ? choice.value : [choice.value[0], choice.value[1]]}
        controller={controller}
        onOpenChange={(open, details) => {
          if (!open && range && held && details.reason !== "item-press") controller.clear();
        }}
        onValueChange={(next, details) => {
          if (details.reason === "imperative") {
            details.cancel();
            return;
          }
          if (next === null) setEmptied((count) => count + 1);
          if (choice.range !== true) choice.onValueChange(typeof next === "string" ? next : null);
          else choice.onValueChange(Array.isArray(next) ? [next[0], next[1]] : null);
        }}
        {...(locale === undefined ? {} : { locale })}
        {...(min === undefined ? {} : { min })}
        {...(max === undefined ? {} : { max })}
        presentation="popover"
        weekdayFormat="narrow"
        fixedWeeks
        disabled={disabled}
        className="flex min-w-0 flex-col gap-(--brne-field-gap,--spacing(1))"
      >
        {(state) => {
          const problem = state.invalid ? rule(locale, range, min, max) : invalid ? error : undefined;
          return (
            <>
              <div className="flex min-w-0 items-center brne-group gap-(--brne-group-gap,--spacing(1.5))">
                {range ? <span id={firstId} hidden>first day</span> : null}
                <DatePickerInput {...(range ? { "aria-labelledby": `${labelId} ${firstId}` } : {})} placeholder={datePattern(locale).placeholder} className={INPUT} data-brne="date-picker-input" />
                {range ? (
                  <>
                    <span aria-hidden="true" className="text-muted-foreground">–</span>
                    <DatePickerInput
                      end
                      aria-label={`${label} last day`}
                      {...(problem === undefined ? {} : { "aria-describedby": problemId })}
                      {...(invalid ? { "aria-invalid": true } : {})}
                      placeholder={datePattern(locale).placeholder}
                      className={INPUT}
                      data-brne="date-picker-end"
                    />
                  </>
                ) : null}
                <DatePickerTrigger aria-label={`${label}, choose ${range ? "two days" : "a day"}`} className={clsx(buttonVariants({ variant: "outline", size: "icon" }), "h-(--brne-field-height,--spacing(8)) w-(--brne-field-height,--spacing(8))")} data-brne="date-picker-trigger"><CalendarIcon aria-hidden="true" /></DatePickerTrigger>
              </div>
              <Month label={label} />
              {problem === undefined ? null : <FieldError id={problemId} match className="brne-text-label brne-own-hint text-destructive-text">{problem}</FieldError>}
            </>
          );
        }}
      </DatePickerRoot>
      {help === undefined ? null : <FieldDescription className="m-0 brne-text-label text-muted-foreground">{help}</FieldDescription>}
    </Field>
  );
}

export { DatePicker };

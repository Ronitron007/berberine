import { pageLocale } from "@ui-sdk/core";
import { datePattern, formatDate } from "@ui-sdk/react/date";
import {
  CalendarDay,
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
import { useEffect, useId, useRef, useState } from "react";

import { clsx } from "clsx";

import { buttonVariants } from "./button.tsx";

// berberine `kit_components.press_type`: one closed DatePicker on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`), one
// date or a range. The props are ours (`ui_sdk.surface`).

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
     * Runs when both days are there. When a person empties one field, it gives `null` until both days are there again.
     * Set `null` at once in page state, and the other field keeps its day. A later `null` empties both fields.
     */
    onValueChange: (value: [start: string, end: string] | null) => void;
  }
);

const INPUT = clsx(
  "h-8 w-full min-w-0 flex-1 rounded-md border border-input brne-well px-2 text-sm tabular-nums transition-[border-color,opacity] placeholder:text-muted-foreground",
  "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
  "aria-invalid:border-destructive-text disabled:cursor-not-allowed disabled:opacity-45",
);
const DAY = clsx(
  "h-6 w-7.5 cursor-default rounded-sm border border-transparent p-0 align-middle hover:bg-accent data-outside:text-muted-foreground data-today:font-bold data-today:underline data-today:underline-offset-2",
  "data-range-middle:rounded-none data-range-middle:bg-primary/25 data-preview:bg-primary/25",
  "not-data-range-middle:data-selected:border-primary-border not-data-range-middle:data-selected:bg-primary not-data-range-middle:data-selected:text-primary-foreground",
  "data-disabled:pointer-events-none data-disabled:opacity-45",
  "focus-visible:relative focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
);
const MONTH_BUTTON = buttonVariants({ variant: "ghost", size: "icon-xs" });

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
  return (
    <DatePickerContent
      aria-label={label}
      sideOffset={4}
      collisionPadding={8}
      className="m-0 flex max-h-(--available-height) max-w-[calc(100vw-1rem)] flex-col gap-1 overflow-y-auto rounded-md border border-input bg-popover p-2 text-popover-foreground brne-raised transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none"
      data-brne="date-picker-content"
    >
      <div className="flex items-center justify-between gap-2">
        <CalendarPrevious className={MONTH_BUTTON}><ChevronLeftIcon aria-hidden="true" /></CalendarPrevious>
        <CalendarHeading className="m-0 text-xs font-semibold" />
        <CalendarNext className={MONTH_BUTTON}><ChevronRightIcon aria-hidden="true" /></CalendarNext>
      </div>
      <CalendarGrid className="mx-auto border-separate border-spacing-0 text-center text-xs tabular-nums">
        <CalendarWeekdays>{(index) => <CalendarWeekday index={index} className="h-4 text-[10px] font-normal text-muted-foreground" />}</CalendarWeekdays>
        <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} className={DAY} data-brne="date-picker-day" />}</CalendarWeeks>
      </CalendarGrid>
    </DatePickerContent>
  );
}

/**
 * What the fields show, when that is not the value: a range with one empty field. UI SDK keeps the day of the other field
 * only while its own value stays a range, but the value of the parent is `null` then.
 */
function useShownValue({ value }: { value: DatePickerProps["value"] }, controller: ReturnType<typeof createDatePickerController>) {
  const fields = useRef<HTMLDivElement>(null);
  const held = value !== null;
  const [before, setBefore] = useState<[start: string, end: string] | null>(null);
  if (held && before !== null) setBefore(null);
  // UI SDK also keeps the field empty when the parent refuses that. `clear` drops that rest, so both fields show the value
  // again. The change that it asks for has the reason "imperative", and goes no further.
  const [emptied, setEmptied] = useState(0);
  useEffect(() => {
    if (emptied > 0 && held) controller.clear();
  }, [controller, emptied, held]);

  const range = held && typeof value !== "string" ? [value[0], value[1]] as [start: string, end: string] : null;
  const noteEmpty = () => {
    setEmptied((count) => count + 1);
    const inputs = [...fields.current?.querySelectorAll("input") ?? []];
    if (inputs.every((input) => input.value === "")) setBefore(null);
    else if (range !== null) setBefore(range);
  };
  return { fields, shown: typeof value === "string" ? value : range ?? before, noteEmpty };
}

/**
 * One date or a range. It shows and reads dates in the order of the language of the computer, and it also reads
 * `YYYY-MM-DD`. It has no time of day, and it can not take several separate days.
 */
function DatePicker({ label, hideLabel = false, min, max, help, error, disabled = false, className, ...choice }: DatePickerProps) {
  const locale = pageLocale();
  const labelId = useId();
  const firstId = useId();
  const problemId = useId();
  const range = choice.range === true;
  const invalid = error !== undefined && error !== "";
  const [controller] = useState(createDatePickerController);
  const { fields, shown, noteEmpty } = useShownValue(choice, controller);
  return (
    <Field invalid={invalid} disabled={disabled} className={clsx("flex min-w-0 flex-col gap-1", className)} data-brne="date-picker">
      <FieldLabel id={labelId} className={hideLabel ? "sr-only" : "text-[11px] text-muted-foreground data-disabled:opacity-45"}>{label}</FieldLabel>
      <DatePickerRoot
        mode={range ? "range" : "single"}
        value={shown}
        controller={controller}
        onOpenChange={(open, details) => {
          if (!open && range && choice.value !== null && details.reason !== "item-press") controller.clear();
        }}
        onValueChange={(next, details) => {
          if (details.reason === "imperative") {
            details.cancel();
            return;
          }
          if (next === null) {
            noteEmpty();
            // UI SDK tells it again at each blur of an empty field.
            if (choice.value === null) return;
          }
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
        ref={fields}
        className="flex min-w-0 flex-col gap-1"
      >
        {(state) => {
          const problem = state.invalid ? rule(locale, range, min, max) : invalid ? error : undefined;
          return (
            <>
              <div className="flex min-w-0 items-center gap-1.5">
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
                <DatePickerTrigger aria-label={`${label}, choose ${range ? "two days" : "a day"}`} className={buttonVariants({ variant: "outline", size: "icon" })} data-brne="date-picker-trigger"><CalendarIcon aria-hidden="true" /></DatePickerTrigger>
              </div>
              <Month label={label} />
              {problem === undefined ? null : <FieldError id={problemId} match className="text-[11px] leading-4 text-destructive-text">{problem}</FieldError>}
            </>
          );
        }}
      </DatePickerRoot>
      {help === undefined ? null : <FieldDescription className="m-0 text-[11px] text-muted-foreground">{help}</FieldDescription>}
    </Field>
  );
}

export { DatePicker };

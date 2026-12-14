"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { normalizeTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 24-hour time field (the browser's own time picker follows its locale, often AM/PM). */
export function Time24({
  name,
  id,
  defaultValue,
  disabled,
  className,
  onValue,
}: {
  name?: string;
  id?: string;
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
  onValue?: (v: string) => void;
}) {
  const [text, setText] = useState(defaultValue ?? "");
  const valid = text === "" || normalizeTime(text) != null;
  return (
    <Input
      id={id}
      name={name}
      value={text}
      disabled={disabled}
      inputMode="numeric"
      placeholder="ÓÓ:PP"
      autoComplete="off"
      maxLength={5}
      aria-invalid={!valid}
      className={cn("w-20 font-mono tabular-nums", className)}
      onChange={(e) => {
        setText(e.target.value);
        const n = normalizeTime(e.target.value);
        onValue?.(n ?? "");
      }}
      onBlur={() => {
        const n = normalizeTime(text);
        if (n) setText(n);
      }}
    />
  );
}

/** Date + 24-hour time, posted as one "YYYY-MM-DDTHH:MM" field named `name`. */
export function DateTime24({
  name,
  id,
  defaultValue,
  required,
}: {
  name: string;
  id?: string;
  /** "YYYY-MM-DDTHH:MM" */
  defaultValue?: string;
  required?: boolean;
}) {
  const [date, setDate] = useState(defaultValue?.slice(0, 10) ?? "");
  const [time, setTime] = useState(defaultValue?.slice(11, 16) ?? "");
  const value = date && time ? `${date}T${time}` : "";
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        type="date"
        value={date}
        required={required}
        onChange={(e) => setDate(e.target.value)}
        className="flex-1"
        aria-label="Dátum"
      />
      <Time24 defaultValue={time} onValue={setTime} className="w-24" />
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

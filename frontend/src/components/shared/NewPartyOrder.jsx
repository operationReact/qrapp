import { Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { Field, FieldLabel, FieldContent } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createPartyOrder } from "@/services/party-order-service";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Minus, Plus, CheckCircle, X, ChevronDown } from "lucide-react";
import {
  CalendarIcon,
  UsersThreeIcon,
  ConfettiIcon,
  MapPinIcon,
  ListBulletsIcon,
  NoteIcon,
} from "@phosphor-icons/react";
import { ButtonGroup } from "@/components/ui/button-group";
import { Textarea } from "@/components/ui/textarea";

// ── Local suggestions ────────────────────────────────────────────────────────
const MENU_SUGGESTIONS = [
  "Veg Biryani",
  "Chicken Biryani",
  "Mutton Biryani",
  "Chicken Curry",
  "Mutton Curry",
  "Paneer Butter Masala",
  "Dal Makhani",
  "Palak Paneer",
  "Chole Bhature",
  "Veg Fried Rice",
  "Chicken Fried Rice",
  "Butter Naan",
  "Tandoori Roti",
  "Live Dosa Counter",
  "Live Paratha Counter",
  "Apricot Delight",
  "Gulab Jamun",
  "Rasgulla",
  "Mango Halwa",
  "Kheer",
  "Jalebi",
  "Samosa",
  "Veg Pakora",
  "Chicken Tikka",
  "Seekh Kebab",
  "Raita",
  "Salad Counter",
  "Masala Chaas",
  "Fresh Lime Soda",
];

const EVENT_TYPES = [
  "Birthday",
  "Wedding",
  "Corporate",
  "Housewarming",
  "Engagement",
  "Anniversary",
  "Baby Shower",
  "Other",
];

function getLocalDateTimeString() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

// ── MenuItemTagInput ─────────────────────────────────────────────────────────
function MenuItemTagInput({ name, value = [], onChange, error }) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const inputRef = useRef(null);
  const wrapRef = useRef(null);

  const filtered = input.trim()
    ? MENU_SUGGESTIONS.filter(
        (s) =>
          s.toLowerCase().includes(input.trim().toLowerCase()) &&
          !value.includes(s),
      )
    : [];

  useEffect(() => {
    const handler = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
        setHi(-1);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const add = (raw) => {
    const v = raw.trim().replace(/,$/, "").trim();
    if (!v || value.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setInput("");
      return;
    }
    onChange([...value, v]);
    setInput("");
    setOpen(false);
    setHi(-1);
    inputRef.current?.focus();
  };

  const remove = (i) => {
    onChange(value.filter((_, idx) => idx !== i));
    inputRef.current?.focus();
  };

  const onKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      hi >= 0 && filtered[hi] ? add(filtered[hi]) : input.trim() && add(input);
    } else if (e.key === "Backspace" && !input && value.length > 0)
      remove(value.length - 1);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setHi(-1);
    } else if (e.key === ",") {
      e.preventDefault();
      input.trim() && add(input);
    }
  };

  return (
    <div ref={wrapRef} className="relative min-w-0">
      <div
        onClick={() => inputRef.current?.focus()}
        className={cn(
          "flex flex-wrap gap-1.5 min-h-[44px] w-full rounded-lg border bg-background px-3 py-2 text-sm cursor-text",
          "focus-within:ring-2 focus-within:ring-ring/50 transition-all",
          error ? "border-destructive" : "border-input",
        )}
      >
        {value.map((item, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-xs font-medium"
          >
            {item}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                remove(i);
              }}
              aria-label={`Remove ${item}`} className="rounded-full hover:bg-primary/20 p-1.5 transition-colors"
            >
              <X size={9} strokeWidth={3} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          name={name}
          id={name}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setOpen(true);
            setHi(-1);
          }}
          onKeyDown={onKey}
          onFocus={() => input.trim() && setOpen(true)}
          placeholder={
            value.length === 0 ? "Search or enter a dish" : "Add more…"
          }
          className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-muted-foreground text-base sm:text-sm py-1"
          autoComplete="off"
        />
        <Button type="button" size="sm" variant="ghost" disabled={!input.trim()} onClick={(e)=>{e.stopPropagation();add(input);}} className="shrink-0 min-h-9" aria-label="Add menu item"><Plus size={16}/> Add</Button>
      </div>
      {open && filtered.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full rounded-lg border border-input bg-popover shadow-lg max-h-40 overflow-y-auto py-1 overscroll-contain">
          {filtered.map((s, i) => (
            <li
              key={s}
              className={cn(
                "px-3 py-2 text-sm cursor-pointer",
                i === hi
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent hover:text-accent-foreground",
              )}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                add(s);
              }}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="mt-1 text-xs text-destructive">{error}</p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          Press{" "}
          <kbd className="font-mono bg-muted px-1 rounded text-[10px]">
            Enter
          </kbd>{" "}
          or{" "}
          <kbd className="font-mono bg-muted px-1 rounded text-[10px]">,</kbd>{" "}
          to add. Backspace removes last.
        </p>
      )}
    </div>
  );
}

// ── PeopleStepper ────────────────────────────────────────────────────────────
function PeopleStepper({ name, value, onChange, error }) {
  const num = Number(value) || 0;
  const step = (delta) => onChange(String(Math.max(10, num + delta)));
  return (
    <div className="w-full">
      <ButtonGroup className="w-full max-w-56">
        <Button variant="secondary" type="button" aria-label="Decrease guests by 10" onClick={() => step(-10)}>
          <Minus size={14} />
        </Button>
        <Input
          aria-invalid={error}
          type="number"
          min="10"
          name={name}
          id={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="50"
          inputMode="numeric" className="text-center text-base sm:text-sm"
        />
        <Button variant="secondary" type="button" aria-label="Increase guests by 10" onClick={() => step(10)}>
          <Plus size={14} />
        </Button>
      </ButtonGroup>
      <div
        className={cn(
          "flex items-center rounded-lg overflow-hidden",
          error ? "border-destructive" : "border-input",
        )}
      ></div>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

// ── EventTypeSelect ──────────────────────────────────────────────────────────
function EventTypeSelect({ name, value, onChange, error }) {
  return (
    <div>
      <div
        className={cn(
          "relative rounded-lg border",
          error ? "border-destructive" : "border-input",
        )}
      >
        <select
          value={value}
          name={name}
          id={name}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent px-3 py-2.5 text-sm outline-none appearance-none pr-8 text-foreground"
        >
          <option value="">Select event type…</option>
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
        />
      </div>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

// ── SuccessScreen ────────────────────────────────────────────────────────────
function SuccessScreen({ onClose }) {
  return (
    <div className="flex flex-col items-center justify-center py-5 px-2 text-center gap-3">
      <div className="rounded-full bg-emerald-50 p-3">
        <CheckCircle size={32} className="text-emerald-500" strokeWidth={1.5} />
      </div>
      <div>
        <h3 className="text-lg font-semibold text-foreground">
          Request Submitted!
        </h3>
        <p className="mt-1.5 text-sm text-muted-foreground max-w-xs">
          Our team will review your requirements and contact you shortly with an
          estimate.
        </p>
      </div>
      <div className="flex flex-col gap-2 w-full max-w-xs mt-2">
        <Link to="/party-orders" onClick={onClose} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Track Order</Link>
        <Button variant="ghost" type="button" onClick={onClose} className="w-full">Done</Button>
      </div>
    </div>
  );
}

// ── Main Form ────────────────────────────────────────────────────────────────
export default function NewPartyOrder({
  className,
  onClose,
  onSuccess,
  hideSubmitButton = false,
  formId = "party-order-form",
  onPendingChange,
}) {
  const [eventDateTime, setEventDateTime] = useState("");
  const [numberOfPeople, setNumberOfPeople] = useState("50");
  const [menuItems, setMenuItems] = useState([]);
  const [venue, setVenue] = useState("");
  const [eventType, setEventType] = useState("");
  const [specialNotes, setSpecialNotes] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const queryClient = useQueryClient();

  const createOrder = useMutation({
    mutationFn: createPartyOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["party-orders"] });
      queryClient.invalidateQueries({ queryKey: ["my-party-orders"] });
      if (onSuccess) {
        onSuccess();
      }
      setSubmitted(true);
    },
    onError: (err) => {
      const message =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        "Failed to submit. Please try again.";
      toast.error(message);
    },
  });

  useEffect(() => {
    onPendingChange?.(createOrder.isPending);
  }, [createOrder.isPending, onPendingChange]);

  if (submitted) return <SuccessScreen onClose={onClose} />;

  const validate = () => {
    const e = {};
    if (!eventDateTime) e.eventDateTime = "Event date and time is required";
    else if (new Date(eventDateTime) <= new Date())
      e.eventDateTime = "Event date must be in the future";
    if (!numberOfPeople || Number(numberOfPeople) < 10)
      e.numberOfPeople = "Minimum 10 people required";
    if (menuItems.length === 0) e.menuItems = "Add at least one menu item";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    const clean = [...new Set(menuItems.map((i) => i.trim()).filter(Boolean))];
    createOrder.mutate({
      // The time as it was picked. The server keeps it as written, so converting it to UTC moved a 7:00 PM party to 1:30 PM.
      eventDateTime: `${eventDateTime.slice(0, 16)}:00`,
      numberOfPeople: Number(numberOfPeople),
      menuItems: clean,
      venue: venue.trim() || undefined,
      eventType: eventType || undefined,
      specialNotes: specialNotes.trim() || undefined,
      budgetAmount: budgetAmount ? Number(budgetAmount) : undefined,
    });
  };

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      className={cn("min-w-0 space-y-3 [&_input]:min-w-0 [&_input]:max-w-full [&_input]:text-base [&_textarea]:text-base sm:[&_input]:text-sm sm:[&_textarea]:text-sm", className)}
    >
      {/* ── Row 1: Event Date + People ─────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field>
          <FieldLabel
            htmlFor="event-date-time"
            className="flex items-center gap-1.5"
          >
            <CalendarIcon weight="bold" className="size-3.5 text-primary" />
            Event Date &amp; Time
          </FieldLabel>
          <FieldContent>
            <Input
              type="datetime-local"
              value={eventDateTime}
              onChange={(e) => setEventDateTime(e.target.value)}
              min={getLocalDateTimeString()}
              className={cn("min-w-0 w-full h-11",errors.eventDateTime && "border-destructive")}
              aria-describedby="party-date-hint"
              id="event-date-time"
            />
            <p id="party-date-hint" className="text-xs text-muted-foreground">Select a future date and time.</p>
            {errors.eventDateTime && (
              <p className="text-xs text-destructive mt-1">
                {errors.eventDateTime}
              </p>
            )}
          </FieldContent>
        </Field>

        <Field>
          <FieldLabel
            htmlFor="number-of-people"
            className="flex items-center gap-1.5"
          >
            <UsersThreeIcon weight="bold" className="size-3.5 text-primary" />
            Number of People
          </FieldLabel>
          <FieldContent>
            <PeopleStepper
              name="number-of-people"
              value={numberOfPeople}
              onChange={setNumberOfPeople}
              error={errors.numberOfPeople}
            />
          </FieldContent>
        </Field>
      </div>

      {/* ── Row 2: Event Type + Venue ──────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field>
          <FieldLabel
            htmlFor="event-type"
            className="flex items-center gap-1.5"
          >
            <ConfettiIcon weight="bold" className="size-3.5 text-primary" />
            Event Type
          </FieldLabel>
          <FieldContent>
            <EventTypeSelect
              name="event-type"
              value={eventType}
              onChange={setEventType}
              error={errors.eventType}
            />
          </FieldContent>
        </Field>

        <Field>
          <FieldLabel htmlFor="venue" className="flex items-center gap-1.5">
            <MapPinIcon weight="bold" className="size-3.5 text-primary" />
            Venue / Area
          </FieldLabel>
          <FieldContent>
            <Input
              placeholder="e.g. Madhapur, Hyderabad"
              name="venue"
              id="venue"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Venue or delivery address
            </p>
          </FieldContent>
        </Field>
      </div>

      {/* ── Row 3: Budget ──────────────────────────────────────────────── */}
      <Field>
        <FieldLabel htmlFor="budget" className="flex items-center gap-1.5">
          Budget{" "}
          <span className="text-muted-foreground font-normal">(optional)</span>
        </FieldLabel>
        <FieldContent>
          <Input
            type="number"
            min="0"
            step="1000"
            placeholder="e.g. 25000"
            name="budget"
            id="budget"
            value={budgetAmount}
            onChange={(e) => setBudgetAmount(e.target.value)}
          />
          <p className="text-xs text-muted-foreground mt-1">
            Approximate total budget (₹)
          </p>
        </FieldContent>
      </Field>

      {/* ── Preferred Menu ─────────────────────────────────────────────── */}
      <Field>
        <FieldLabel htmlFor="menu" className="flex items-center gap-1.5">
          <ListBulletsIcon weight="bold" className="size-3.5 text-primary" />
          Preferred Menu
        </FieldLabel>
        <FieldContent>
          <MenuItemTagInput
            name="menu"
            value={menuItems}
            onChange={setMenuItems}
            error={errors.menuItems}
          />
        </FieldContent>
      </Field>

      {/* ── Special Notes ──────────────────────────────────────────────── */}
      <Field>
        <FieldLabel
          htmlFor="special-notes"
          className="flex items-center gap-1.5"
        >
          <NoteIcon weight="bold" className="size-3.5 text-primary" />
          Special Notes{" "}
          <span className="text-muted-foreground font-normal">(optional)</span>
        </FieldLabel>
        <FieldContent>
          <Textarea
            name="special-notes"
            id="special-notes"
            rows={3}
            placeholder="Serving staff, live counters, sweet preferences, dietary restrictions…"
            value={specialNotes}
            onChange={(e) => setSpecialNotes(e.target.value)}
            className="resize-none"
          />
        </FieldContent>
      </Field>

      {/* ── Submit ─────────────────────────────────────────────────────── */}
      {!hideSubmitButton && (
        <Button
          type="submit"
          className="w-full h-11 text-sm font-medium"
          disabled={createOrder.isPending}
        >
          {createOrder.isPending ? "Submitting…" : "Request Estimate"}
        </Button>
      )}
    </form>
  );
}

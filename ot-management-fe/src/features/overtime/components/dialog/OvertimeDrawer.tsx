'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Trash2 } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/shared/components/ui/sheet';
import { Form } from '@/shared/components/ui/form';
import { Button } from '@/shared/components/ui/button';
import type { Overtime, OvertimeRules } from '@/shared/api';
import { OVERTIME_EMPTY, createOvertimeSchema, type OvertimeFormValues } from '@/features/overtime/schemas/overtime.schema';
import { useOvertimeRulesQuery } from '@/features/overtime/hooks/queries/useOvertimeRulesQuery';
import { defaultTimesFor, isDateLocked, windowFor } from '@/features/overtime/utils/rules';
import { OvertimeForm } from '../form/OvertimeForm';
import { OvertimeUsagePanel } from '../form/OvertimeUsagePanel';

interface OvertimeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Overtime | null;
  defaultDate?: string;
  isSubmitting: boolean;
  onSubmit: (values: OvertimeFormValues) => void;
  onDelete?: () => void;
  isDeleting?: boolean;
}

function toFormValues(
  overtime: Overtime | null,
  defaultDate: string | undefined,
  rules: OvertimeRules | undefined,
): OvertimeFormValues {
  if (!overtime) {
    const date = defaultDate ?? '';
    return { date, ...defaultTimesFor(date, rules) };
  }
  return {
    date: overtime.date,
    startTime: overtime.startTime,
    endTime: overtime.endTime,
  };
}

export function OvertimeDrawer({
  open,
  onOpenChange,
  editing,
  defaultDate,
  isSubmitting,
  onSubmit,
  onDelete,
  isDeleting,
}: OvertimeDrawerProps) {
  const { data: rules } = useOvertimeRulesQuery();
  // Read through a ref so the schema — and the resolver the form was created
  // with — sees the rules once they arrive without being rebuilt.
  const rulesRef = useRef(rules);
  useEffect(() => {
    rulesRef.current = rules;
  }, [rules]);
  const schema = useMemo(
    () => createOvertimeSchema((date) => windowFor(date, rulesRef.current), () => rulesRef.current?.lunchBreak),
    [],
  );

  const form = useForm<OvertimeFormValues>({
    resolver: zodResolver(schema),
    defaultValues: OVERTIME_EMPTY,
    mode: 'onChange',
  });

  // The default range last filled in, to tell it apart from one the user chose.
  const suggestedRef = useRef(defaultTimesFor('', undefined));

  useEffect(() => {
    if (!open) return;
    const values = toFormValues(editing, defaultDate, rulesRef.current);
    form.reset(values);
    suggestedRef.current = defaultTimesFor(values.date, rulesRef.current);
  }, [open, editing, defaultDate, form]);

  const date = useWatch({ control: form.control, name: 'date' });

  // A new registration follows the chosen day's default hours. Hours the user
  // picked are kept, unless the new day does not allow them at all.
  useEffect(() => {
    if (!open || editing) return;
    // Read from the form: right after a reset the watched value is one render behind.
    const { date: chosen, startTime, endTime } = form.getValues();
    const previous = suggestedRef.current;
    const next = defaultTimesFor(chosen, rules);
    suggestedRef.current = next;

    const untouched = startTime === previous.startTime && endTime === previous.endTime;
    const allowed = windowFor(chosen, rules);
    // "HH:mm" strings sort chronologically.
    const outside = Boolean(chosen && rules) && (startTime < allowed.start || endTime > allowed.end);
    if (!untouched && !outside) return;
    if (startTime === next.startTime && endTime === next.endTime) return;

    form.setValue('startTime', next.startTime);
    form.setValue('endTime', next.endTime);
    form.clearErrors(['startTime', 'endTime']);
  }, [open, editing, date, rules, form]);

  // A closed month cannot be left (the stored date) or entered (the chosen one).
  const locked = (editing ? isDateLocked(editing.date, rules) : false) || isDateLocked(date, rules);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{editing ? 'Edit overtime' : 'Register overtime'}</SheetTitle>
          <SheetDescription>
            {editing ? 'Update the details of this overtime entry.' : 'Log a new overtime entry.'}
          </SheetDescription>
        </SheetHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
              <OvertimeForm control={form.control} rules={rules} />
              {!locked && (
                <OvertimeUsagePanel date={date} />
              )}
            </div>
            <SheetFooter>
              <Button type="submit" disabled={isSubmitting || locked}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                {editing ? 'Save changes' : 'Register overtime'}
              </Button>
              {editing && onDelete && (
                <Button
                  type="button"
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  onClick={onDelete}
                  disabled={isDeleting || isSubmitting || isDateLocked(editing.date, rules)}
                >
                  {isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  Delete
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                Cancel
              </Button>
            </SheetFooter>
          </form>
        </Form>
      </SheetContent>
    </Sheet>
  );
}

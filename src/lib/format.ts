const numberFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integerFormatter = new Intl.NumberFormat('en-IN');

export function formatMoney(paise: number): string {
  const sign = paise < 0 ? '−' : '';
  return `${sign}৳${numberFormatter.format(Math.abs(paise) / 100)}`;
}

export function formatSignedMoney(paise: number): string {
  if (paise > 0) return `+৳${numberFormatter.format(paise / 100)}`;
  if (paise < 0) return `−৳${numberFormatter.format(Math.abs(paise) / 100)}`;
  return `৳${numberFormatter.format(0)}`;
}

export function formatMoneyForInput(paise: number): string {
  const abs = Math.abs(paise);
  const taka = Math.floor(abs / 100);
  return `${paise < 0 ? '-' : ''}${taka}.${String(abs % 100).padStart(2, '0')}`;
}

export function formatWeight(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const fraction = hundredths % 100;
  return `${integerFormatter.format(whole)}.${String(fraction).padStart(2, '0')}`;
}

export function formatHundredthsForInput(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  return `${whole}.${String(hundredths % 100).padStart(2, '0')}`;
}

export function formatPieces(pieces: number): string {
  return integerFormatter.format(pieces);
}

export function formatDateDisplay(date: string): string {
  const [year, month, day] = date.split('-');
  if (!year || !month || !day) return date;
  return `${day}/${month}/${year}`;
}

export function todayDhaka(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function parseHundredths(input: string): number | null {
  let cleaned = input.trim().replace(/,/g, '').replace(/[০-৯]/g, (digit) =>
    String('০১২৩৪৫৬৭৮৯'.indexOf(digit)),
  );
  if (!cleaned) return null;
  if (cleaned.startsWith('.')) cleaned = `0${cleaned}`;
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const value = whole * 100 + fraction;
  return Number.isSafeInteger(value) ? value : null;
}

export function parsePositiveHundredths(input: string): number | null {
  const value = parseHundredths(input);
  return value !== null && value > 0 ? value : null;
}

export function parsePieces(input: string): number | null {
  const cleaned = input.trim().replace(/,/g, '').replace(/[০-৯]/g, (digit) =>
    String('০১২৩৪৫৬৭৮৯'.indexOf(digit)),
  );
  if (!/^\d{1,9}$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function calculateSaleTotal(weightHundredths: number, pricePaise: number): number {
  return Math.floor((weightHundredths * pricePaise + 50) / 100);
}

export function initialOf(name: string): string {
  return name.trim().charAt(0) || '?';
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

// Public holidays, worked out at build time for every country with a city guide, so "open now",
// the route planners and the shop pages know about them without anyone typing dates in.
// Each holiday is either "closed" (shops in that country almost all shut, often by law) or "varies"
// (many open, some don't): a "varies" day keeps the shop's usual hours but says to check.
// A shop or city closure set in the editor always wins over these, e.g. a shop that opens on
// Christmas Day can add that date with its hours.
// To add a country: add its name, exactly as written in the city guides, to RULES below.

export type Holiday = { date: string; name: string; closed: boolean };

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const plus = (date: string, days: number) => { const [y, m, d] = date.split("-").map(Number); return iso(y, m, d + days); };
const weekday = (date: string) => (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7; // Mon 0 … Sun 6

// Western Easter Sunday (anonymous Gregorian algorithm).
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}
// Orthodox Easter Sunday (Julian computus, moved to the Gregorian calendar; right for 1900–2099).
function orthodoxEaster(y: number) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return plus(iso(y, month, day), 13);
}
// The nth given weekday of a month (n = -1 for the last one).
function nth(y: number, m: number, wd: number, n: number) {
  if (n > 0) { const first = iso(y, m, 1); return plus(first, ((wd - weekday(first) + 7) % 7) + (n - 1) * 7); }
  const last = iso(y, m + 1, 0); return plus(last, -((weekday(last) - wd + 7) % 7));
}
// The first given weekday on or after a date, e.g. Midsummer Eve is the Friday from 19 June.
const onOrAfter = (date: string, wd: number) => plus(date, (wd - weekday(date) + 7) % 7);

type Rule = [date: string, name: string, closed?: boolean, cities?: string[]];
const C = true;

const RULES: Record<string, (y: number) => Rule[]> = {
  France: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, 1), "Easter Monday"], [iso(y, 5, 1), "Labour Day", C], [iso(y, 5, 8), "Victory in Europe Day"],
    [plus(e, 39), "Ascension Day"], [plus(e, 50), "Whit Monday"], [iso(y, 7, 14), "Bastille Day"], [iso(y, 8, 15), "Assumption Day"],
    [iso(y, 11, 1), "All Saints' Day"], [iso(y, 11, 11), "Armistice Day"], [iso(y, 12, 25), "Christmas Day", C],
  ]; },
  Netherlands: (y) => { const e = easter(y), kd = iso(y, 4, 27); return [
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, -2), "Good Friday"], [e, "Easter Sunday"], [plus(e, 1), "Easter Monday"],
    [weekday(kd) === 6 ? iso(y, 4, 26) : kd, "King's Day"], [iso(y, 5, 5), "Liberation Day"], [plus(e, 39), "Ascension Day"],
    [plus(e, 49), "Whit Sunday"], [plus(e, 50), "Whit Monday"], [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Boxing Day"],
  ]; },
  Belgium: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, 1), "Easter Monday"], [iso(y, 5, 1), "Labour Day"], [plus(e, 39), "Ascension Day"],
    [plus(e, 50), "Whit Monday"], [iso(y, 7, 21), "National Day"], [iso(y, 8, 15), "Assumption Day"], [iso(y, 11, 1), "All Saints' Day"],
    [iso(y, 11, 11), "Armistice Day"], [iso(y, 12, 25), "Christmas Day", C],
  ]; },
  Germany: (y) => { const e = easter(y); return [
    // Shops close on every public holiday by law.
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 3, 8), "International Women's Day", C, ["berlin"]], [plus(e, -2), "Good Friday", C],
    [plus(e, 1), "Easter Monday", C], [iso(y, 5, 1), "Labour Day", C], [plus(e, 39), "Ascension Day", C], [plus(e, 50), "Whit Monday", C],
    [iso(y, 10, 3), "German Unity Day", C], [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Second Day of Christmas", C],
  ]; },
  Austria: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 6), "Epiphany", C], [plus(e, 1), "Easter Monday", C], [iso(y, 5, 1), "Labour Day", C],
    [plus(e, 39), "Ascension Day", C], [plus(e, 50), "Whit Monday", C], [plus(e, 60), "Corpus Christi", C], [iso(y, 8, 15), "Assumption Day", C],
    [iso(y, 10, 26), "National Day", C], [iso(y, 11, 1), "All Saints' Day", C], [iso(y, 12, 8), "Immaculate Conception"],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "St Stephen's Day", C],
  ]; },
  Switzerland: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 2), "Berchtold's Day", C, ["zurich"]], [plus(e, -2), "Good Friday", C],
    [plus(e, 1), "Easter Monday", C], [iso(y, 5, 1), "Labour Day", false, ["zurich"]], [plus(e, 39), "Ascension Day", C],
    [plus(e, 50), "Whit Monday", C], [iso(y, 8, 1), "Swiss National Day", C], [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "St Stephen's Day", C],
  ]; },
  Norway: (y) => { const e = easter(y); return [
    // Shops close on every public holiday by law.
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, -3), "Maundy Thursday", C], [plus(e, -2), "Good Friday", C], [plus(e, 1), "Easter Monday", C],
    [iso(y, 5, 1), "Labour Day", C], [iso(y, 5, 17), "Constitution Day", C], [plus(e, 39), "Ascension Day", C], [plus(e, 50), "Whit Monday", C],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Boxing Day", C],
  ]; },
  Denmark: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, -3), "Maundy Thursday", C], [plus(e, -2), "Good Friday", C], [plus(e, 1), "Easter Monday", C],
    [plus(e, 39), "Ascension Day", C], [plus(e, 50), "Whit Monday", C], [iso(y, 6, 5), "Constitution Day"], [iso(y, 12, 24), "Christmas Eve"],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Boxing Day", C], [iso(y, 12, 31), "New Year's Eve"],
  ]; },
  Sweden: (y) => { const e = easter(y), eve = onOrAfter(iso(y, 6, 19), 4); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 6), "Epiphany"], [plus(e, -2), "Good Friday"], [plus(e, 1), "Easter Monday"],
    [iso(y, 5, 1), "May Day"], [plus(e, 39), "Ascension Day"], [iso(y, 6, 6), "National Day"], [eve, "Midsummer Eve", C],
    [plus(eve, 1), "Midsummer Day"], [onOrAfter(iso(y, 10, 31), 5), "All Saints' Day"], [iso(y, 12, 24), "Christmas Eve", C],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Boxing Day"], [iso(y, 12, 31), "New Year's Eve"],
  ]; },
  Finland: (y) => { const e = easter(y), eve = onOrAfter(iso(y, 6, 19), 4); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 6), "Epiphany"], [plus(e, -2), "Good Friday"], [plus(e, 1), "Easter Monday"],
    [iso(y, 5, 1), "May Day"], [plus(e, 39), "Ascension Day"], [eve, "Midsummer Eve"], [plus(eve, 1), "Midsummer Day", C],
    [onOrAfter(iso(y, 10, 31), 5), "All Saints' Day"], [iso(y, 12, 6), "Independence Day"], [iso(y, 12, 24), "Christmas Eve"],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Boxing Day"],
  ]; },
  "United Kingdom": (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day"], [plus(e, -2), "Good Friday"], [e, "Easter Sunday"], [plus(e, 1), "Easter Monday"],
    [nth(y, 5, 0, 1), "Early May bank holiday"], [nth(y, 5, 0, -1), "Spring bank holiday"], [nth(y, 8, 0, -1), "Summer bank holiday"],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Boxing Day"],
  ]; },
  Ireland: (y) => { const e = easter(y), feb1 = iso(y, 2, 1); return [
    [iso(y, 1, 1), "New Year's Day"], [weekday(feb1) === 4 ? feb1 : nth(y, 2, 0, 1), "St Brigid's Day"], [iso(y, 3, 17), "St Patrick's Day"],
    [plus(e, 1), "Easter Monday"], [nth(y, 5, 0, 1), "May bank holiday"], [nth(y, 6, 0, 1), "June bank holiday"],
    [nth(y, 8, 0, 1), "August bank holiday"], [nth(y, 10, 0, -1), "October bank holiday"], [iso(y, 12, 25), "Christmas Day", C],
    [iso(y, 12, 26), "St Stephen's Day"],
  ]; },
  Spain: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 6), "Epiphany"], [plus(e, -3), "Maundy Thursday", false, ["madrid"]], [plus(e, -2), "Good Friday"],
    [plus(e, 1), "Easter Monday", false, ["barcelona"]], [iso(y, 5, 1), "Labour Day", C], [iso(y, 5, 2), "Community of Madrid Day", false, ["madrid"]],
    [iso(y, 5, 15), "San Isidro", false, ["madrid"]], [iso(y, 6, 24), "Sant Joan", false, ["barcelona"]], [iso(y, 8, 15), "Assumption Day"],
    [iso(y, 9, 11), "National Day of Catalonia", false, ["barcelona"]], [iso(y, 9, 24), "La Mercè", false, ["barcelona"]],
    [iso(y, 10, 12), "National Day"], [iso(y, 11, 1), "All Saints' Day"], [iso(y, 11, 9), "Almudena", false, ["madrid"]],
    [iso(y, 12, 6), "Constitution Day"], [iso(y, 12, 8), "Immaculate Conception"], [iso(y, 12, 25), "Christmas Day", C],
    [iso(y, 12, 26), "St Stephen's Day", false, ["barcelona"]],
  ]; },
  Italy: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 6), "Epiphany"], [e, "Easter Sunday"], [plus(e, 1), "Easter Monday"],
    [iso(y, 4, 25), "Liberation Day"], [iso(y, 5, 1), "Labour Day"], [iso(y, 6, 2), "Republic Day"], [iso(y, 6, 24), "St John's Day", false, ["florence"]],
    [iso(y, 6, 29), "Saints Peter and Paul", false, ["rome"]], [iso(y, 8, 15), "Ferragosto"], [iso(y, 11, 1), "All Saints' Day"],
    [iso(y, 12, 7), "Sant'Ambrogio", false, ["milan"]], [iso(y, 12, 8), "Immaculate Conception"], [iso(y, 12, 25), "Christmas Day", C],
    [iso(y, 12, 26), "St Stephen's Day"],
  ]; },
  Portugal: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, -2), "Good Friday"], [e, "Easter Sunday"], [iso(y, 4, 25), "Freedom Day"], [iso(y, 5, 1), "Labour Day"],
    [plus(e, 60), "Corpus Christi"], [iso(y, 6, 10), "Portugal Day"], [iso(y, 6, 13), "St Anthony's Day", false, ["lisbon"]],
    [iso(y, 8, 15), "Assumption Day"], [iso(y, 10, 5), "Republic Day"], [iso(y, 11, 1), "All Saints' Day"], [iso(y, 12, 1), "Restoration of Independence"],
    [iso(y, 12, 8), "Immaculate Conception"], [iso(y, 12, 25), "Christmas Day", C],
  ]; },
  Greece: (y) => { const e = orthodoxEaster(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 6), "Epiphany"], [plus(e, -48), "Clean Monday"], [iso(y, 3, 25), "Independence Day", C],
    [plus(e, -2), "Orthodox Good Friday"], [e, "Orthodox Easter Sunday", C], [plus(e, 1), "Orthodox Easter Monday"], [iso(y, 5, 1), "Labour Day"],
    [plus(e, 50), "Whit Monday"], [iso(y, 8, 15), "Assumption Day"], [iso(y, 10, 28), "Ohi Day"], [iso(y, 12, 25), "Christmas Day", C],
    [iso(y, 12, 26), "Synaxis of the Mother of God"],
  ]; },
  Romania: (y) => { const e = orthodoxEaster(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 1, 2), "New Year holiday"], [iso(y, 1, 6), "Epiphany"], [iso(y, 1, 7), "St John's Day"],
    [iso(y, 1, 24), "Union Day"], [plus(e, -2), "Orthodox Good Friday"], [e, "Orthodox Easter Sunday", C], [plus(e, 1), "Orthodox Easter Monday"],
    [iso(y, 5, 1), "Labour Day"], [iso(y, 6, 1), "Children's Day"], [plus(e, 49), "Orthodox Whit Sunday"], [plus(e, 50), "Orthodox Whit Monday"],
    [iso(y, 8, 15), "Assumption Day"], [iso(y, 11, 30), "St Andrew's Day"], [iso(y, 12, 1), "National Day"], [iso(y, 12, 25), "Christmas Day", C],
    [iso(y, 12, 26), "Second Day of Christmas"],
  ]; },
  Hungary: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [iso(y, 3, 15), "National Day"], [plus(e, -2), "Good Friday"], [e, "Easter Sunday", C],
    [plus(e, 1), "Easter Monday"], [iso(y, 5, 1), "Labour Day"], [plus(e, 49), "Whit Sunday"], [plus(e, 50), "Whit Monday"],
    [iso(y, 8, 20), "St Stephen's Day"], [iso(y, 10, 23), "National Day"], [iso(y, 11, 1), "All Saints' Day"], [iso(y, 12, 24), "Christmas Eve"],
    [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "Second Day of Christmas", C],
  ]; },
  Czechia: (y) => { const e = easter(y); return [
    [iso(y, 1, 1), "New Year's Day", C], [plus(e, -2), "Good Friday"], [plus(e, 1), "Easter Monday"], [iso(y, 5, 1), "Labour Day"],
    [iso(y, 5, 8), "Liberation Day"], [iso(y, 7, 5), "Saints Cyril and Methodius Day"], [iso(y, 7, 6), "Jan Hus Day"],
    [iso(y, 9, 28), "Statehood Day"], [iso(y, 10, 28), "Independence Day"], [iso(y, 11, 17), "Freedom and Democracy Day"],
    [iso(y, 12, 24), "Christmas Eve"], [iso(y, 12, 25), "Christmas Day", C], [iso(y, 12, 26), "St Stephen's Day"],
  ]; },
};

// Holidays for one city from a date onwards, for this year and the next two, sorted by date.
export function holidaysFor(country: string, city: string, from: string): Holiday[] {
  const rule = RULES[country];
  if (!rule) return [];
  const y = Number(from.slice(0, 4));
  return [y, y + 1, y + 2].flatMap(rule)
    .filter(([date, , , cities]) => date >= from && (!cities || cities.includes(city)))
    .map(([date, name, closed]) => ({ date, name, closed: !!closed }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

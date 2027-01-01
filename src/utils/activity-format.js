// Cache formatters across rows and state updates.
export function activityFormat(hass) {
  const locale = hass?.locale || {};
  const lang = locale.language || hass?.language || undefined;
  const timeZone = locale.time_zone === "local" ? undefined : hass?.config?.time_zone;
  const time = new Intl.DateTimeFormat(locale.time_format === "system" ? undefined : lang, {
    hour: "numeric", minute: "2-digit", timeZone,
    hourCycle: ({"12":"h12", "24":"h23"})[locale.time_format]
  });
  const date = new Intl.DateTimeFormat(locale.date_format === "system" ? undefined : lang, {
    year:"numeric", month:"2-digit", day:"2-digit", timeZone
  });
  const pattern = {DMY:"DD/MM/YYYY", MDY:"MM/DD/YYYY", YMD:"YYYY-MM-DD",
    custom:locale.date_format_custom}[locale.date_format];
  const relative = new Intl.RelativeTimeFormat(lang, {style:"short"});
  return (ts, now) => {
    let day = date.format(ts);
    if (pattern) {
      const p = Object.fromEntries(date.formatToParts(ts).map(x => [x.type,x.value]));
      const fields = {YYYY:p.year, YY:p.year.slice(-2), MM:p.month, DD:p.day,
        M:p.month.replace(/^0/,""), D:p.day.replace(/^0/,"")};
      day = pattern.replace(/YYYY|YY|MM|DD|M|D/g, key => fields[key]);
    }
    const seconds = Math.max(0, (now-ts)/1000);
    const [unit,size] = seconds < 60 ? ["second",1] : seconds < 3600 ? ["minute",60] :
      seconds < 86400 ? ["hour",3600] : ["day",86400];
    return day+" "+time.format(ts)+" · "+relative.format(-Math.floor(seconds/size),unit);
  };
}

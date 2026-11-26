/**
 * Year-round usability estimate.
 *
 * Winter freezes are what stop an RV site from being used year-round
 * (frozen lines and tanks, propane use, cold nights). In Florida the number of
 * freeze nights a year rises with latitude: near zero south of about 28.3°N
 * (Orlando–Tampa), around 15 near Gainesville and 25–35 in the Panhandle.
 * This linear fit is a coarse estimate, not station data. For a national
 * version, replace it with NOAA 1991–2020 normals ("days with min ≤ 32°F")
 * by county.
 */
export function estimateFreezeNights(lat) {
  return Math.max(0, Math.round((lat - 28.3) * 13.5));
}

export function climateCheck(lat) {
  const freezeNightsEst = estimateFreezeNights(lat);
  const score = Math.max(0, Math.min(100, Math.round(100 - freezeNightsEst * 1.2)));
  const usableMonths = freezeNightsEst <= 3 ? 12 : freezeNightsEst <= 15 ? 11 : freezeNightsEst <= 30 ? 10 : 9;
  const band = lat < 27.3 ? 'South Florida' : lat < 28.9 ? 'Central Florida' : lat < 29.9 ? 'North Central Florida' : 'North Florida / Panhandle';
  return { freezeNightsEst, usableMonths, band, score };
}

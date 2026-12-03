package household.skylight.board;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.IOException;
import java.net.URL;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.*;
import org.json.*;

/**
 * Live CTA predictions for Wellington and the two nearby bus stops. Schedule-based train estimates are dropped.
 * Until an API key is saved, that feed is read from CTA's public tracker pages instead, every 15 seconds.
 * The official APIs are polled every 30 seconds to stay well inside CTA's daily request limits.
 */
final class Arrivals {
    private static final ZoneId CHICAGO = ZoneId.of("America/Chicago");
    private static final DateTimeFormatter BUS_TIME = DateTimeFormatter.ofPattern("yyyyMMdd HH:mm[:ss]");
    private static final String STATION = "41210";
    private static final String BUS_STOPS = "5963,5765,11029,14896";
    private final SharedPreferences keys;
    private static final Pattern TRAIN_ROW = Pattern.compile("<a href=\"([^\"]*)\"[^>]*class=\"estimated-arrivals-line ([a-z-]+)\"[^>]*>(.*?)</a>", Pattern.DOTALL);
    private static final Pattern TRAIN_DEST = Pattern.compile("ea-line-title-bottom\">(.*?)</span>", Pattern.DOTALL);
    private static final Pattern TRAIN_TIME = Pattern.compile("ea-line-time\">(.*?)<span class=\"ea-line-icon", Pattern.DOTALL);
    private static final Pattern RUN = Pattern.compile("[?&;]rn=(\\d+)");
    private static final Pattern BUS_ROW = Pattern.compile("class=\"routenumber\">#(\\d+).*?class=\"routedir\">(.*?)</span>.*?class=\"routedest\">\\s*to\\s*(.*?)</span>.*?class=\"esttime\">(.*?)</span>", Pattern.DOTALL);
    private static final Pattern MINUTES = Pattern.compile("(\\d+)\\s*min");
    private static final long API_INTERVAL = 29_000;
    private JSONObject trains, buses;
    private long apiCheck;
    volatile byte[] response;

    Arrivals(Context ctx) throws JSONException {
        keys = ctx.getSharedPreferences("cta", Context.MODE_PRIVATE);
        publish();
    }

    boolean hasTrainKey() { return !keys.getString("train", "").isEmpty(); }
    boolean hasBusKey() { return !keys.getString("bus", "").isEmpty(); }

    /** Tests each supplied key against its API before saving it. Empty values keep the saved key. */
    synchronized void save(String train, String bus) throws Exception {
        SharedPreferences.Editor edit = keys.edit();
        if (!train.isEmpty()) {
            try { trains = group(trains(checked(train))); }
            catch (Exception e) { throw new IOException("Train Tracker did not accept that key (or could not be reached)."); }
            edit.putString("train", train);
        }
        if (!bus.isEmpty()) {
            try { buses = group(buses(checked(bus))); }
            catch (Exception e) { throw new IOException("Bus Tracker did not accept that key (or could not be reached)."); }
            edit.putString("bus", bus);
        }
        if (!edit.commit()) throw new IOException("Could not save keys");
        publish();
    }

    synchronized void refresh() {
        String train = keys.getString("train", ""), bus = keys.getString("bus", "");
        long now = System.currentTimeMillis();
        boolean api = now - apiCheck >= API_INTERVAL;
        if (api) apiCheck = now;
        try {
            if (train.isEmpty()) trains = group(trainPage(now));
            else if (api) trains = group(trains(train));
        } catch (Exception ignored) { /* Clients age out the last result. */ }
        try {
            if (bus.isEmpty()) buses = group(busPage(now));
            else if (api) buses = group(buses(bus));
        } catch (Exception ignored) { /* Clients age out the last result. */ }
        try { publish(); } catch (JSONException ignored) {}
    }

    private void publish() throws JSONException {
        JSONObject out = new JSONObject();
        if (trains != null) out.put("trains", trains);
        if (buses != null) out.put("buses", buses);
        response = FilesAndNetwork.bytes(out.toString());
    }

    private static String checked(String key) throws IOException {
        if (!key.matches("[A-Za-z0-9]{8,64}")) throw new IOException("Invalid key format");
        return key;
    }

    private static JSONObject group(List<JSONObject> rows) throws JSONException {
        rows.sort(Comparator.comparingLong(r -> r.optLong("due")));
        JSONArray list = new JSONArray();
        for (JSONObject row : rows) list.put(row);
        return new JSONObject().put("at", System.currentTimeMillis()).put("rows", list);
    }

    private static JSONArray list(Object value) {
        if (value instanceof JSONArray) return (JSONArray) value;
        JSONArray single = new JSONArray();
        if (value instanceof JSONObject) single.put(value);
        return single;
    }

    private static String get(URL url) throws IOException {
        String host = url.getHost();
        return FilesAndNetwork.text(FilesAndNetwork.fetch(url, 500_000, u -> u.getHost().equals(host)));
    }

    private static List<JSONObject> trains(String key) throws Exception {
        JSONObject root = new JSONObject(get(new URL("https://lapi.transitchicago.com/api/1.0/ttarrivals.aspx?key=" + key +
            "&mapid=" + STATION + "&max=20&outputType=JSON"))).getJSONObject("ctatt");
        if (!"0".equals(root.optString("errCd", "0"))) throw new IOException("Train Tracker refused the request");
        JSONArray eta = list(root.opt("eta"));
        List<JSONObject> rows = new ArrayList<>();
        for (int i = 0; i < eta.length(); i++) {
            JSONObject e = eta.getJSONObject(i);
            String route = e.optString("rt");
            if ("1".equals(e.optString("isSch")) || !route.matches("Brn|P")) continue;
            rows.add(new JSONObject().put("route", route).put("run", e.optString("rn")).put("dest", e.optString("destNm"))
                .put("due", LocalDateTime.parse(e.getString("arrT")).atZone(CHICAGO).toInstant().toEpochMilli())
                .put("approaching", "1".equals(e.optString("isApp"))).put("delayed", "1".equals(e.optString("isDly"))));
        }
        return rows;
    }

    private static List<JSONObject> buses(String key) throws Exception {
        JSONObject root = new JSONObject(get(new URL("https://www.ctabustracker.com/bustime/api/v2/getpredictions?key=" + key +
            "&stpid=" + BUS_STOPS + "&top=20&format=json"))).getJSONObject("bustime-response");
        JSONArray errors = list(root.opt("error"));
        for (int i = 0; i < errors.length(); i++) {
            String msg = errors.getJSONObject(i).optString("msg").toLowerCase(Locale.ROOT);
            // "No arrival times" and "No service scheduled" just mean an empty stop.
            if (msg.contains("key") || msg.contains("transaction") || msg.contains("internal")) throw new IOException("Bus Tracker refused the request");
        }
        JSONArray prd = list(root.opt("prd"));
        List<JSONObject> rows = new ArrayList<>();
        for (int i = 0; i < prd.length(); i++) {
            JSONObject p = prd.getJSONObject(i);
            String route = p.optString("rt"), countdown = p.optString("prdctdn");
            // "D" rows are departure estimates from a terminal, not buses on their way to this stop.
            if (!route.matches("8|76") || "D".equals(p.optString("typ"))) continue;
            rows.add(new JSONObject().put("route", route).put("stop", p.optString("stpid")).put("dest", p.optString("des"))
                .put("vehicle", p.optString("vid")).put("heading", p.optString("rtdir").toLowerCase(Locale.ROOT))
                .put("due", LocalDateTime.parse(p.getString("prdtm"), BUS_TIME).atZone(CHICAGO).toInstant().toEpochMilli())
                .put("approaching", "DUE".equals(countdown))
                .put("delayed", p.optBoolean("dly") || "DLY".equals(countdown)));
        }
        return rows;
    }

    private static String text(String html) {
        return html.replaceAll("<[^>]*>", " ").replace("&nbsp;", " ").replace("&#39;", "'").replace("&quot;", "\"")
            .replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").replaceAll("\\s+", " ").trim();
    }

    /** Minutes from a tracker page countdown, or -1 for "Delayed". */
    private static long minutes(String time) throws IOException {
        String t = time.toLowerCase(Locale.ROOT);
        if (t.startsWith("due") || t.startsWith("approaching")) return 0;
        if (t.startsWith("delayed") || t.startsWith("dly")) return -1;
        Matcher m = MINUTES.matcher(t);
        if (!m.find()) throw new IOException("Unrecognized countdown");
        return Long.parseLong(m.group(1));
    }

    private static JSONObject pageRow(String route, String dest, String time, long now) throws Exception {
        long m = minutes(time);
        return new JSONObject().put("route", route).put("dest", dest).put("due", now + Math.max(m, 0) * 60000)
            .put("approaching", m == 0).put("delayed", m < 0);
    }

    /** Train Tracker's station page marks GPS-tracked trains with its wifi icon and estimates with a clock. */
    static List<JSONObject> parseTrainPage(String html, long now) throws Exception {
        List<JSONObject> rows = new ArrayList<>();
        Matcher row = TRAIN_ROW.matcher(html);
        while (row.find()) {
            String body = row.group(3), line = row.group(2);
            String route = line.equals("brown-line") ? "Brn" : line.startsWith("purple-line") ? "P" : null;
            if (route == null || !body.contains("#icon-wifi\"")) continue;
            Matcher dest = TRAIN_DEST.matcher(body), time = TRAIN_TIME.matcher(body), run = RUN.matcher(row.group(1));
            if (!dest.find() || !time.find()) throw new IOException("Unrecognized train row");
            rows.add(pageRow(route, text(dest.group(1)), text(time.group(1)), now).put("run", run.find() ? run.group(1) : ""));
        }
        if (rows.isEmpty() && !html.contains("Wellington")) throw new IOException("Unrecognized station page");
        return rows;
    }

    /** CTA's DIY display only lists buses Bus Tracker is following. */
    static List<JSONObject> parseBusPage(String html, long now) throws Exception {
        List<JSONObject> rows = new ArrayList<>();
        for (String block : html.split("class=\"trackeroutput\"")) {
            Matcher m = BUS_ROW.matcher(block);
            if (!m.find() || !m.group(1).matches("8|76")) continue;
            rows.add(pageRow(m.group(1), text(m.group(3)), text(m.group(4)), now).put("stop", text(m.group(2))));
        }
        if (rows.isEmpty() && !html.contains("bus tracker")) throw new IOException("Unrecognized bus page");
        return rows;
    }

    private static List<JSONObject> trainPage(long now) throws Exception {
        return parseTrainPage(get(new URL("https://www.transitchicago.com/traintracker/arrivaltimes/?sid=" + STATION)), now);
    }

    private static List<JSONObject> busPage(long now) throws Exception {
        return parseBusPage(get(new URL("https://www.transitchicago.com/diydisplay/showarrivals.aspx?stopid=" + BUS_STOPS + "&size=small")), now);
    }
}

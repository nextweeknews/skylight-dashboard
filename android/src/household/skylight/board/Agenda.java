package household.skylight.board;

import android.content.Context;
import android.os.*;
import android.webkit.*;
import java.io.*;
import java.net.URL;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.json.*;

final class Agenda {
    private final Context ctx;
    private final File sourcesFile;
    private JSONArray sources;
    private final Set<String> failed = new HashSet<>();
    volatile byte[] response = FilesAndNetwork.bytes("{\"configured\":false,\"rows\":[]}");
    Agenda(Context ctx) throws Exception {
        this.ctx = ctx;
        sourcesFile = new File(ctx.getFilesDir(), "sources.json");
        try { sources = new JSONArray(FilesAndNetwork.text(FilesAndNetwork.saved(sourcesFile, 1024*1024))); }
        catch (FileNotFoundException missing) { sources = new JSONArray(); }
        publish();
    }
    int count() { return sources.length(); }
    private File cache(String id) { return new File(ctx.getFilesDir(), "agenda-" + id + ".json"); }

    private JSONArray parse(String ics, String name, Site site) throws Exception {
        CompletableFuture<JSONArray> result = new CompletableFuture<>();
        Handler main = new Handler(Looper.getMainLooper());
        AtomicReference<WebView> parser = new AtomicReference<>();
        main.post(() -> {
            try {
                if (result.isDone()) return;
                WebView view = new WebView(ctx);
                parser.set(view);
                view.getSettings().setJavaScriptEnabled(true);
                view.getSettings().setBlockNetworkLoads(true);
                view.getSettings().setAllowFileAccess(false);
                view.getSettings().setAllowContentAccess(false);
                view.setWebViewClient(new WebViewClient() {
                    @Override public void onPageFinished(WebView browser, String url) {
                        if (result.isDone()) return;
                        String js = FilesAndNetwork.text(site.files.get("parser.js")) + "\n;parseCalendar(" +
                            JSONObject.quote(ics) + "," + JSONObject.quote(name) + ")";
                        browser.evaluateJavascript(js, value -> {
                            try { result.complete(new JSONArray(value)); }
                            catch (Exception e) { result.completeExceptionally(new IOException("Invalid calendar")); }
                        });
                    }
                });
                view.loadDataWithBaseURL(null, "<html></html>", "text/html", "UTF-8", null);
            } catch (RuntimeException e) { result.completeExceptionally(e); }
        });
        try { return result.get(40, TimeUnit.SECONDS); }
        finally {
            result.cancel(false);
            main.post(() -> { WebView view = parser.get(); if (view != null) view.destroy(); });
        }
    }
    void checkParser(Site candidate) throws Exception {
        String today = java.time.LocalDate.now(java.time.ZoneId.of("America/Chicago"))
            .format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
        String sample = String.join("\r\n", "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Host check//EN",
            "X-WR-CALNAME:Display check", "BEGIN:VEVENT", "UID:host-parser-check", "DTSTART;VALUE=DATE:" + today,
            "SUMMARY:Parser check", "END:VEVENT", "END:VCALENDAR");
        JSONArray result = parse(sample, "Calendar", candidate);
        if (result.length() != 1 || !result.getJSONObject(0).optBoolean("allDay")
                || !"Display check".equals(result.getJSONObject(0).optString("calendar"))) {
            throw new IOException("Incompatible calendar parser");
        }
    }
    private void fetch(JSONObject source, Site site, int index) throws Exception {
        URL url = FilesAndNetwork.feed(source.getString("url"));
        String ics = FilesAndNetwork.text(FilesAndNetwork.fetch(url, 5_000_000, FilesAndNetwork::apple));
        JSONArray rows = parse(ics, "Calendar " + (index+1), site);
        JSONObject snapshot = new JSONObject().put("rows", rows).put("fetchedAt", Instant.now().toString());
        FilesAndNetwork.save(cache(source.getString("id")), FilesAndNetwork.bytes(snapshot.toString()));
    }
    void add(String input, Site site) throws Exception {
        String url = FilesAndNetwork.feed(input).toString();
        for (int i=0;i<count();i++) if (url.equals(sources.getJSONObject(i).getString("url"))) return;
        JSONObject source = new JSONObject().put("id", UUID.randomUUID().toString()).put("url", url);
        fetch(source, site, count());
        JSONArray next = new JSONArray(sources.toString()).put(source);
        saveSources(next);
        publish();
    }
    void remove(int number) throws Exception {
        if (number < 1 || number > count()) throw new IOException("Unknown calendar number");
        String id = sources.getJSONObject(number-1).getString("id");
        JSONArray next = new JSONArray(sources.toString());
        next.remove(number-1);
        saveSources(next);
        new android.util.AtomicFile(cache(id)).delete();
        failed.remove(id);
        publish();
    }
    private void saveSources(JSONArray next) throws Exception {
        FilesAndNetwork.save(sourcesFile, FilesAndNetwork.bytes(next.toString()));
        sources = next;
    }
    void refresh(Site site) throws Exception {
        for (int i=0;i<count();i++) {
            JSONObject source = sources.getJSONObject(i);
            String id = source.getString("id");
            try { fetch(source, site, i); failed.remove(id); }
            catch (Exception e) { failed.add(id); }
        }
        publish();
    }
    private void publish() throws Exception {
        List<JSONObject> rows = new ArrayList<>();
        String oldest = null;
        for (int i=0;i<count();i++) {
            String id = sources.getJSONObject(i).getString("id");
            try {
                JSONObject snapshot = new JSONObject(FilesAndNetwork.text(FilesAndNetwork.saved(cache(id), 8_000_000)));
                String when = snapshot.getString("fetchedAt");
                if (oldest==null || Instant.parse(when).isBefore(Instant.parse(oldest))) oldest = when;
                JSONArray entries = snapshot.getJSONArray("rows");
                for(int j=0;j<entries.length();j++) rows.add(entries.getJSONObject(j));
            } catch (Exception e) { failed.add(id); }
        }
        rows.sort(Comparator.comparingLong((JSONObject a) -> a.optLong("start")).thenComparing(a -> a.optString("title")));
        JSONObject value = new JSONObject().put("configured",count()>0).put("calendarCount",count()).put("delayed",!failed.isEmpty())
            .put("fetchedAt", oldest).put("rows",new JSONArray(rows));
        response = FilesAndNetwork.bytes(value.toString());
    }
}

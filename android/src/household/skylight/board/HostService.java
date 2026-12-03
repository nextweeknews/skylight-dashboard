package household.skylight.board;

import android.app.*;
import android.content.*;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.IBinder;
import java.io.*;
import java.net.*;
import java.time.Instant;
import java.util.concurrent.*;
import org.json.*;

public final class HostService extends Service {
    volatile Site site;
    Agenda agenda;
    volatile byte[] routes=FilesAndNetwork.bytes("{\"routes\":{}}");
    private final ScheduledExecutorService network=Executors.newSingleThreadScheduledExecutor();
    private final ScheduledExecutorService background=Executors.newSingleThreadScheduledExecutor();
    private final ExecutorService calendars=Executors.newSingleThreadExecutor();
    private volatile String pin;
    private volatile String updateStatus = "Waiting for first check";
    private LocalHttp loop, lan;
    private InetAddress serving;
    private volatile LocalServerSocket control;

    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onCreate() {
        super.onCreate();
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("host","Home dashboard",NotificationManager.IMPORTANCE_LOW));
        startForeground(11,new Notification.Builder(this,"host").setContentTitle("Lakeview Board").setContentText("Home Wi-Fi dashboard")
            .setSmallIcon(android.R.drawable.ic_menu_my_calendar).build());
        try {
            site=Site.initial(this);
            agenda=new Agenda(this);
            pin=getSharedPreferences("home",MODE_PRIVATE).getString("router","");
        } catch(Exception e) { stopSelf(); return; }
        network.scheduleWithFixedDelay(this::listeners,0,3,TimeUnit.SECONDS);
        new Thread(this::controls,"board-usb").start();
        background.scheduleWithFixedDelay(this::update,8,900,TimeUnit.SECONDS);
        background.scheduleWithFixedDelay(() -> calendars.execute(() -> {
            try { if(paired()!=null) agenda.refresh(site); } catch(Exception ignored) {}
        }),2,900,TimeUnit.SECONDS);
    }
    @Override public int onStartCommand(Intent i,int flags,int id) { return START_STICKY; }

    HomeNetwork paired() {
        HomeNetwork n=HomeNetwork.current(this);
        return n!=null && n.fingerprint.equals(pin)?n:null;
    }
    private synchronized void listeners() {
        try {
            if(loop==null) loop=new LocalHttp(this,InetAddress.getByName("127.0.0.1"));
            HomeNetwork n=paired();
            InetAddress next=n==null?null:n.address;
            if(java.util.Objects.equals(next,serving)) return;
            if(lan!=null) lan.close();
            lan=null; serving=null;
            if(next!=null) { lan=new LocalHttp(this,next); serving=next; }
        } catch(Exception ignored) { /* Recheck on the next pass. */ }
    }
    private void update() {
        if(paired()==null) return;
        try {
            Site next = site.update(this, agenda);
            updateStatus = next == site ? "Up to date" : "Installed release";
            site = next;
        } catch (Exception e) {
            updateStatus = "Kept current build (" + e.getClass().getSimpleName() + ")";
        }
        try {
            JSONObject statuses=new JSONObject();
            for(String filter:new String[]{"type=rail","routeid=8,76"}) {
                URL url=new URL("https://lapi.transitchicago.com/api/1.0/routes.aspx?"+filter+"&outputType=JSON");
                JSONObject result=new JSONObject(FilesAndNetwork.text(FilesAndNetwork.fetch(url,500_000,u->u.getHost().equals("lapi.transitchicago.com"))));
                Object entries=result.getJSONObject("CTARoutes").get("RouteInfo");
                JSONArray list=entries instanceof JSONArray?(JSONArray)entries:new JSONArray().put(entries);
                for(int i=0;i<list.length();i++) {
                    JSONObject route=list.getJSONObject(i);
                    String id=route.getString("ServiceId");
                    if(id.matches("Brn|P|8|76")) statuses.put(id,route.getString("RouteStatus"));
                }
            }
            routes=FilesAndNetwork.bytes(new JSONObject().put("fetchedAt",Instant.now().toString()).put("routes",statuses).toString());
        } catch(Exception ignored) { /* The client labels stale route status. */ }
    }
    private void controls() {
        try(LocalServerSocket server=new LocalServerSocket("household.skylight.board.setup")) {
            control=server;
            while(!network.isShutdown()) {
                try(LocalSocket peer=server.accept()) {
                    int uid=peer.getPeerCredentials().getUid();
                    if(uid!=2000 && uid!=0) continue;
                    peer.setSoTimeout(10000);
                    JSONObject reply;
                    try {
                        DataInputStream input=new DataInputStream(peer.getInputStream());
                        int size=input.readInt();
                        if(size<=0 || size>16384) throw new IOException("Invalid request length");
                        byte[] frame=new byte[size]; input.readFully(frame);
                        String raw=FilesAndNetwork.text(frame);
                        JSONObject req=new JSONObject(raw);
                        reply=calendars.submit(()->command(req)).get(100,TimeUnit.SECONDS);
                    } catch(Exception e) { reply=new JSONObject().put("ok",false).put("error","Request failed. Check the selected calendar link and home Wi-Fi."); }
                    peer.getOutputStream().write(FilesAndNetwork.bytes(reply.toString()));
                } catch(Exception ignored) { /* Isolate a disconnected setup client. */ }
            }
        } catch(IOException ignored) {}
    }
    private JSONObject command(JSONObject request) throws Exception {
        String action=request.getString("action");
        if(action.equals("pair")) {
            HomeNetwork n=HomeNetwork.current(this);
            if(n==null) throw new IOException("No supported home Wi-Fi");
            pin=n.fingerprint;
            if(!getSharedPreferences("home",MODE_PRIVATE).edit().putString("router",pin).commit()) throw new IOException("Pairing failed");
            listeners();
            background.execute(this::update);
        } else if(action.equals("add")) {
            if(paired()==null) throw new IOException("Away from home");
            agenda.add(request.getString("url"),site);
        } else if(action.equals("remove")) {
            agenda.remove(request.getInt("number"));
        } else if(action.equals("update")) {
            background.submit(this::update).get(95,TimeUnit.SECONDS);
        } else if(!action.equals("status")) throw new IOException("Unknown action");
        HomeNetwork n=paired();
        return new JSONObject().put("ok",true).put("calendars",agenda.count()).put("paired",n!=null)
            .put("address",n==null?"":n.address.getHostAddress()).put("version",site.version).put("updateStatus",updateStatus);
    }
    @Override public synchronized void onDestroy() {
        network.shutdownNow(); background.shutdownNow(); calendars.shutdownNow();
        if(loop!=null) loop.close();
        if(lan!=null) lan.close();
        try { if(control!=null) control.close(); } catch(IOException ignored) {}
        super.onDestroy();
    }
}

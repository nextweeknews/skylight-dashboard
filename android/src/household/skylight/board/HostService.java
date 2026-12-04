package household.skylight.board;

import android.app.*;
import android.content.*;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.IBinder;
import java.io.*;
import java.net.*;
import java.util.concurrent.*;
import org.json.*;

public final class HostService extends Service {
    volatile Site site;
    Agenda agenda;
    Arrivals arrivals;
    HostUpdate host;
    private final ScheduledExecutorService network=Executors.newSingleThreadScheduledExecutor();
    private final ScheduledExecutorService background=Executors.newSingleThreadScheduledExecutor();
    private final ExecutorService calendars=Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService transit=Executors.newSingleThreadScheduledExecutor();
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
            arrivals=new Arrivals(this);
            host=new HostUpdate(this);
            host.started();
            pin=getSharedPreferences("home",MODE_PRIVATE).getString("router","");
        } catch(Exception e) { stopSelf(); return; }
        network.scheduleWithFixedDelay(this::listeners,0,3,TimeUnit.SECONDS);
        new Thread(this::controls,"board-usb").start();
        background.scheduleWithFixedDelay(() -> update(false),8,900,TimeUnit.SECONDS);
        background.scheduleWithFixedDelay(() -> calendars.execute(() -> {
            try { if(paired()!=null) agenda.refresh(site); } catch(Exception ignored) {}
        }),2,900,TimeUnit.SECONDS);
        transit.scheduleWithFixedDelay(() -> {
            try { if(paired()!=null) arrivals.refresh(); } catch(Exception ignored) {}
        },3,15,TimeUnit.SECONDS);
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
    /** The web bundle, then the host app itself. `force` (the setup tool's update) retries a host version that failed. */
    private void update(boolean force) {
        if(paired()==null) return;
        try {
            Site next = site.update(this, agenda);
            updateStatus = next == site ? "Up to date" : "Installed release";
            site = next;
        } catch (Exception e) {
            updateStatus = "Kept current build (" + e.getClass().getSimpleName() + ")";
        }
        try { host.check(force); }
        catch (Exception e) { HostUpdate.note(this, "Kept current host (" + e.getClass().getSimpleName() + ": " + e.getMessage() + ")"); }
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
                    } catch(Exception e) { reply=new JSONObject().put("ok",false).put("error","Request failed. Check the calendar link or CTA key you entered and the home Wi-Fi."); }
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
            background.execute(() -> update(false));
        } else if(action.equals("add")) {
            if(paired()==null) throw new IOException("Away from home");
            agenda.add(request.getString("url"),site);
        } else if(action.equals("remove")) {
            agenda.remove(request.getInt("number"));
        } else if(action.equals("cta")) {
            if(paired()==null) throw new IOException("Away from home");
            try { arrivals.save(request.optString("train").trim(),request.optString("bus").trim()); }
            catch(IOException e) { return new JSONObject().put("ok",false).put("error",e.getMessage()); }
        } else if(action.equals("update")) {
            background.submit(() -> update(true)).get(95,TimeUnit.SECONDS);
        } else if(!action.equals("status")) throw new IOException("Unknown action");
        HomeNetwork n=paired();
        return new JSONObject().put("ok",true).put("calendars",agenda.count()).put("paired",n!=null)
            .put("address",n==null?"":n.address.getHostAddress()).put("version",site.version).put("updateStatus",updateStatus)
            .put("hostVersion",host.installed()).put("hostUpdate",host.status())
            .put("trainKey",arrivals.hasTrainKey()).put("busKey",arrivals.hasBusKey());
    }
    @Override public synchronized void onDestroy() {
        network.shutdownNow(); background.shutdownNow(); calendars.shutdownNow(); transit.shutdownNow();
        if(loop!=null) loop.close();
        if(lan!=null) lan.close();
        try { if(control!=null) control.close(); } catch(IOException ignored) {}
        super.onDestroy();
    }
}

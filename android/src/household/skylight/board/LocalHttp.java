package household.skylight.board;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

final class LocalHttp implements AutoCloseable {
    static final int PORT = 8787;
    private final ServerSocket listener = new ServerSocket();
    private final ThreadPoolExecutor requests = new ThreadPoolExecutor(2,8,30,TimeUnit.SECONDS,new ArrayBlockingQueue<>(24));
    private final HostService host;
    private final InetAddress address;
    LocalHttp(HostService host, InetAddress address) throws IOException {
        this.host=host; this.address=address;
        listener.setReuseAddress(true);
        listener.bind(new InetSocketAddress(address,PORT),24);
        new Thread(this::accept, "board-http").start();
    }
    private void accept() {
        while (!listener.isClosed()) {
            try {
                Socket client = listener.accept();
                try { requests.execute(() -> serve(client)); }
                catch (RejectedExecutionException busy) { client.close(); }
            } catch (IOException e) { break; }
        }
    }
    private static String line(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        while (buf.size()<4096) {
            int b=in.read();
            if (b<0) throw new EOFException();
            if(b=='\n') return buf.toString("US-ASCII").trim();
            buf.write(b);
        }
        throw new IOException("Request too long");
    }
    private void serve(Socket client) {
        try (Socket s=client; InputStream in=new BufferedInputStream(s.getInputStream()); OutputStream out=s.getOutputStream()) {
            s.setSoTimeout(3500);
            HomeNetwork net = host.paired();
            if (net==null || (!address.isLoopbackAddress() && (!address.equals(net.address) || !net.subnet.contains(s.getInetAddress())))) {
                reply(out,403,"text/plain",new byte[0],false); return;
            }
            String[] first = line(in).split(" ");
            if (first.length!=3 || !(first[0].equals("GET") || first[0].equals("HEAD"))) {
                reply(out,405,"text/plain",new byte[0],false); return;
            }
            Map<String,String> headers=new HashMap<>();
            for(int i=0;;i++) {
                String h=line(in);
                if(h.isEmpty()) break;
                int colon=h.indexOf(':');
                if(i>=48 || colon<1) return;
                String key=h.substring(0,colon).toLowerCase(Locale.ROOT);
                if(headers.put(key,h.substring(colon+1).trim())!=null && key.equals("host")) return;
            }
            String authority=address.getHostAddress()+":"+PORT;
            String origin=headers.get("origin");
            if(!authority.equals(headers.get("host")) || (origin!=null && !origin.equals("http://"+authority))) {
                reply(out,403,"text/plain",new byte[0],false); return;
            }
            String path=first[1].split("\\?",2)[0];
            if (path.startsWith("/data/") && "cross-site".equals(headers.get("sec-fetch-site"))) {
                reply(out,403,"text/plain",new byte[0],false); return;
            }
            byte[] data=null;
            if ("/data/calendar.json".equals(path)) data=host.agenda.response;
            else if ("/data/arrivals.json".equals(path)) data=host.arrivals.response;
            else if (path.equals("/") || path.equals("/index.html")) data=host.site.files.get("index.html");
            else if (path.equals("/version.json") || path.matches("/assets/[A-Za-z0-9._-]+")) data=host.site.files.get(path.substring(1));
            String type=path.endsWith(".json")?"application/json":path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".woff2")?"font/woff2":"text/html; charset=utf-8";
            reply(out,data==null?404:200,type,data==null?new byte[0]:data,first[0].equals("HEAD"));
        } catch(IOException ignored) { /* closed connection */ }
    }
    private static void reply(OutputStream out,int code,String type,byte[] data,boolean head) throws IOException {
        String status=code==200?"OK":code==403?"Forbidden":code==405?"Method Not Allowed":"Not Found";
        String headers="HTTP/1.1 "+code+" "+status+"\r\nContent-Type: "+type+"\r\nContent-Length: "+data.length+
            "\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nCross-Origin-Resource-Policy: same-origin"+
            "\r\nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://api.open-meteo.com https://api.weather.gov; img-src 'self' data: https://server.arcgisonline.com https://opengeo.ncep.noaa.gov; object-src 'none'; base-uri 'none'; frame-ancestors 'none'\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        if(!head) out.write(data);
    }
    public void close() { try { listener.close(); } catch(IOException ignored) {} requests.shutdownNow(); }
}

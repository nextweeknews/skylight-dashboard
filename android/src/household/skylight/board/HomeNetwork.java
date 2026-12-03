package household.skylight.board;

import android.content.Context;
import android.net.*;
import java.net.*;
import java.security.MessageDigest;

final class HomeNetwork {
    final InetAddress address;
    final IpPrefix subnet;
    final String fingerprint;
    HomeNetwork(InetAddress address, IpPrefix subnet, String fingerprint) {
        this.address = address;
        this.subnet = subnet;
        this.fingerprint = fingerprint;
    }

    static HomeNetwork current(Context ctx) {
        ConnectivityManager cm = ctx.getSystemService(ConnectivityManager.class);
        Network net = cm.getActiveNetwork();
        NetworkCapabilities caps = cm.getNetworkCapabilities(net);
        LinkProperties links = cm.getLinkProperties(net);
        if (caps == null || links == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return null;
        InetAddress router4 = null, router6 = null;
        for (RouteInfo route : links.getRoutes()) {
            if (!route.isDefaultRoute()) continue;
            InetAddress gw = route.getGateway();
            if (gw instanceof Inet4Address && gw.isSiteLocalAddress()) router4 = gw;
            if (gw instanceof Inet6Address && gw.isLinkLocalAddress()) router6 = gw;
        }
        if (router4 == null || router6 == null) return null;
        for (LinkAddress link : links.getLinkAddresses()) {
            InetAddress addr = link.getAddress();
            if (!(addr instanceof Inet4Address) || !addr.isSiteLocalAddress()) continue;
            IpPrefix subnet = new IpPrefix(addr, link.getPrefixLength());
            if (!subnet.contains(router4)) continue;
            try {
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                digest.update(router4.getAddress());
                digest.update(router6.getAddress());
                digest.update(subnet.getRawAddress());
                digest.update((byte)link.getPrefixLength());
                return new HomeNetwork(addr, subnet, android.util.Base64.encodeToString(digest.digest(), android.util.Base64.NO_WRAP));
            } catch (java.security.NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
        }
        return null;
    }
}

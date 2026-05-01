import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
} from "react-native";
import { WebView } from "react-native-webview";
import * as Location from "expo-location";
import { ensureConnected } from "../socket";
import { API_BASE_URL } from "../config";
import ConnectionBadge from "../components/ConnectionBadge";
const mono = Platform.OS === "ios" ? "Courier New" : "monospace";

const buildLeafletHTML = (myLat, myLng, partnerLat, partnerLng) => `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#map{margin:0;padding:0;height:100%;width:100%;}</style>
</head>
<body>
<div id="map"></div>
<script>
  const map = L.map('map');
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'OSM'
  }).addTo(map);

  const myIcon = L.divIcon({className:'',html:'<div style="background:#FFB3D1;width:16px;height:16px;border-radius:50%;border:2.5px solid #111;"></div>'});
  const partnerIcon = L.divIcon({className:'',html:'<div style="background:#B8F0C8;width:16px;height:16px;border-radius:50%;border:2.5px solid #111;"></div>'});

  let myMarker = null;
  let partnerMarker = null;

  function updateMyPos(lat, lng) {
    if (myMarker) myMarker.setLatLng([lat, lng]);
    else myMarker = L.marker([lat, lng], {icon: myIcon}).addTo(map).bindPopup('Kamu');
    fitMap();
  }

  function updatePartnerPos(lat, lng) {
    if (partnerMarker) partnerMarker.setLatLng([lat, lng]);
    else partnerMarker = L.marker([lat, lng], {icon: partnerIcon}).addTo(map).bindPopup('Partner');
    fitMap();
  }

  function fitMap() {
    const markers = [myMarker, partnerMarker].filter(Boolean);
    if (markers.length === 1) map.setView(markers[0].getLatLng(), 15);
    else if (markers.length === 2) {
      const group = L.featureGroup(markers);
      map.fitBounds(group.getBounds().pad(0.3));
    }
  }

  ${myLat && myLng ? `updateMyPos(${myLat}, ${myLng});` : ""}
  ${partnerLat && partnerLng ? `updatePartnerPos(${partnerLat}, ${partnerLng});` : ""}
  ${!(myLat && myLng) ? `map.setView([-6.9, 107.6], 13);` : ""}

  document.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'my') updateMyPos(msg.lat, msg.lng);
    if (msg.type === 'partner') updatePartnerPos(msg.lat, msg.lng);
    if (msg.type === 'fit') fitMap();
  });
  window.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'my') updateMyPos(msg.lat, msg.lng);
    if (msg.type === 'partner') updatePartnerPos(msg.lat, msg.lng);
    if (msg.type === 'fit') fitMap();
  });
</script>
</body>
</html>
`;

export default function TrackingScreen({ userInfo }) {
  const { userId, name } = userInfo;
  const [myCoords, setMyCoords] = useState(null);
  const [partnerCoords, setPartnerCoords] = useState(null);
  const [sharing, setSharing] = useState(false);

  const webViewRef = useRef(null);
  const locationSub = useRef(null);
  const socketRef = useRef(null);

  useEffect(() => {
    initSocket();
    return () => {
      socketRef.current?.off("location_update");
      stopSharing();
    };
  }, []);

  const initSocket = async () => {
    // Fix: tambah serverUrl dan await — sesuai signature ensureConnected(serverUrl, userId, name, partnerId)
    const socket = await ensureConnected(API_BASE_URL, userId, name, null);
    if (!socket) {
      console.error("TrackingScreen: socket gagal konek");
      return;
    }
    socketRef.current = socket;

    socket.on("location_update", (data) => {
      if (data.from !== userId) {
        const coords = {
          lat: data.lat,
          lng: data.lng,
          timestamp: data.timestamp,
        };
        setPartnerCoords(coords);
        postToMap({ type: "partner", lat: data.lat, lng: data.lng });
      }
    });
  };

  const postToMap = (msg) => {
    webViewRef.current?.postMessage(JSON.stringify(msg));
  };

  const startSharing = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission ditolak", "Butuh akses lokasi buat fitur ini");
      return;
    }

    locationSub.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, distanceInterval: 10 },
      (loc) => {
        const { latitude: lat, longitude: lng } = loc.coords;
        setMyCoords({ lat, lng });
        postToMap({ type: "my", lat, lng });
        socketRef.current?.emit("location_update", {
          userId,
          lat,
          lng,
          accuracy: loc.coords.accuracy,
        });
      },
    );
    setSharing(true);
  };

  const stopSharing = () => {
    locationSub.current?.remove();
    locationSub.current = null;
    setSharing(false);
  };

  const handleToggle = () => (sharing ? stopSharing() : startSharing());
  const handleFit = () => postToMap({ type: "fit" });

  const fmtCoord = (c) =>
    c ? `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}` : "—";

  return (
    <View style={styles.container}>
      <ConnectionBadge socket={socketRef.current} />
      <Text style={styles.pageTitle}>TRACKING</Text>

      <View style={styles.mapWrapper}>
        <WebView
          ref={webViewRef}
          originWhitelist={["*"]}
          source={{
            html: buildLeafletHTML(
              myCoords?.lat,
              myCoords?.lng,
              partnerCoords?.lat,
              partnerCoords?.lng,
            ),
          }}
          style={styles.map}
          javaScriptEnabled
        />
      </View>

      <View style={styles.row}>
        <View
          style={[styles.coordCard, { backgroundColor: "#B8F0C8", flex: 1 }]}
        >
          <Text style={styles.label}>KAMU</Text>
          <Text style={styles.coordText}>{fmtCoord(myCoords)}</Text>
        </View>
        <View style={[styles.coordCard, { flex: 1 }]}>
          <Text style={styles.label}>PARTNER</Text>
          <Text style={styles.coordText}>{fmtCoord(partnerCoords)}</Text>
          {partnerCoords?.timestamp && (
            <Text style={styles.timestamp}>
              {new Date(partnerCoords.timestamp).toLocaleTimeString("id-ID")}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.row}>
        <TouchableOpacity
          style={[
            styles.button,
            { flex: 2, backgroundColor: sharing ? "#111" : "#B8F0C8" },
          ]}
          onPress={handleToggle}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.buttonText, { color: sharing ? "#B8F0C8" : "#111" }]}
          >
            {sharing ? "STOP SHARING" : "MULAI SHARING"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, { flex: 1, backgroundColor: "#fff" }]}
          onPress={handleFit}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>FIT</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F0E8", padding: 16 },
  pageTitle: {
    fontFamily: mono,
    fontSize: 24,
    fontWeight: "800",
    color: "#111",
    marginBottom: 12,
    letterSpacing: 3,
  },
  mapWrapper: {
    flex: 1,
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    overflow: "hidden",
    marginBottom: 12,
    shadowColor: "#111",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  map: { flex: 1 },
  row: { flexDirection: "row", gap: 10, marginBottom: 10 },
  coordCard: {
    backgroundColor: "#fff",
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    padding: 12,
    shadowColor: "#111",
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 2,
  },
  label: {
    fontFamily: mono,
    fontSize: 10,
    fontWeight: "700",
    color: "#555",
    letterSpacing: 2,
    marginBottom: 4,
  },
  coordText: {
    fontFamily: mono,
    fontSize: 12,
    color: "#111",
  },
  timestamp: {
    fontFamily: mono,
    fontSize: 10,
    color: "#888",
    marginTop: 2,
  },
  button: {
    borderWidth: 2.5,
    borderColor: "#111",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    shadowColor: "#111",
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 2,
  },
  buttonText: {
    fontFamily: mono,
    fontSize: 13,
    fontWeight: "800",
    color: "#111",
    letterSpacing: 1,
  },
});

// Browser-side stand-in for the MapTiler SDK (maptiler-sdk.umd.min.js).
//
// Served instead of the real library by useMapStub() in maptiler-stub.js, so
// pages with a map behave the same in every browser, with no API key, no
// network and no WebGL. It provides only what the app's map scripts call
// (showPage.js, clusterMap.js) and records what they pass in
// window.__maptilerStub, so a test can check what the map would have shown.

(function () {
    const record = (window.__maptilerStub = { maps: [], markers: [], sources: {}, layers: [], popups: [] });

    class Popup {
        constructor(options) { this.options = options; record.popups.push(this); }
        setLngLat(lngLat) { this.lngLat = lngLat; return this; }
        setHTML(html) { this.html = html; return this; }
        addTo() { return this; }
    }

    class Marker {
        constructor() { record.markers.push(this); }
        setLngLat(lngLat) { this.lngLat = lngLat; return this; }
        setPopup(popup) { this.popup = popup; return this; }
        addTo() { return this; }
    }

    class Map {
        constructor(options) {
            this.options = options;
            this.handlers = {};
            record.maps.push({ container: options.container, center: options.center, zoom: options.zoom });
            // The real map fires "load" once its style is ready.
            setTimeout(() => (this.handlers.load || []).forEach(handler => handler()), 0);
        }
        on(event, layerOrHandler, handler) {
            const fn = typeof layerOrHandler === 'function' ? layerOrHandler : handler;
            (this.handlers[event] ||= []).push(fn);
            return this;
        }
        addSource(id, source) { record.sources[id] = source; }
        addLayer(layer) { record.layers.push(layer.id); }
        addControl() { return this; }
        getSource() { return { getClusterExpansionZoom: async () => 10 }; }
        getCanvas() { return { style: {} }; }
        queryRenderedFeatures() { return []; }
        easeTo() {}
    }

    class MaptilerNavigationControl {}

    window.maptilersdk = {
        config: {},
        MapStyle: { STREETS: 'streets', BRIGHT: 'bright' },
        Map,
        Marker,
        Popup,
        MaptilerNavigationControl
    };
})();

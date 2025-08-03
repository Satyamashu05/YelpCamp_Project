maptilersdk.config.apiKey = maptilerApiKey;
const map = new maptilersdk.Map({
    container: 'map',
    style: maptilersdk.MapStyle.STREETS,
    center: campgroundData.geometry.coordinates,
    zoom: 10
});

// Add marker
new maptilersdk.Marker()
    .setLngLat(campgroundData.geometry.coordinates)
    .setPopup(
        new maptilersdk.Popup({ offset: 25 })
            .setHTML(
                `<h3>${campgroundData.title}</h3><p>${campgroundData.location}</p>`
            )
    )
    .addTo(map);
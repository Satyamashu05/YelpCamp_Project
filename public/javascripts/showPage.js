// public/javascripts/showPageMap.js

maptilersdk.config.apiKey = maptilerApiKey;

const map = new maptilersdk.Map({
    container: 'map', // ID of the div in your show.ejs
    style: maptilersdk.MapStyle.STREETS, // Map style
    center: campground.geometry.coordinates, // [longitude, latitude]
    zoom: 10
});

// Add a marker to the map
new maptilersdk.Marker()
    .setLngLat(campground.geometry.coordinates)
    .setPopup(
        new maptilersdk.Popup({ offset: 25 })
            .setHTML(
                `<h3>${campground.title}</h3><p>${campground.location}</p>`
            )
    )
    .addTo(map);
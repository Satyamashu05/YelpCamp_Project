// 1. Require dotenv so we connect to the same database as app.js
if (process.env.NODE_ENV !== "production") {
    require('dotenv').config();
}

const mongoose = require('mongoose');
const cities = require('./cities');
const { descriptors, places } = require('./seedHelpers');
const Campground = require('../models/campground');

// 2. Use the exact same connection logic as your app.js
const dbUrl = process.env.DB_URL || 'mongodb://127.0.0.1:27017/yelp-camp';

mongoose.connect(dbUrl)
    .then(() => console.log(`Database connected for seeding: ${dbUrl}`))
    .catch((err) => console.log("Error connecting to mongoose,", err));

const sample = array => array[Math.floor(Math.random() * array.length)];

const seedDB = async () => {
    // This wipes the old campgrounds
    await Campground.deleteMany({});
    
    for (let i = 0; i < 3; i++) {
        let random1000 = Math.floor(Math.random() * 1000);
        let randPrice = Math.floor(Math.random() * 100);
        
        const city = new Campground({
            // WARNING: Make sure this author ID actually exists in your current DB!
            author: '6883765312e85293dd2e4296', 
            title: `${sample(descriptors)} ${sample(places)}`,
            location: `${cities[random1000].city}, ${cities[random1000].state}`,
            geometry: {
                type: 'Point',
                coordinates: [cities[random1000].longitude, cities[random1000].latitude]
            },
            images: [
                {
                    url: 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753939180/YelpCamp/xlszh5qeyhap3u8ddf7x.jpg',
                    // MATCH THIS TO THE URL!
                    filename: 'YelpCamp/xlszh5qeyhap3u8ddf7x',   
                },
                {
                    url: 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753906370/YelpCamp/ouakg040vpsqphifjbbk.jpg',
                    // MATCH THIS TO THE URL!
                    filename: 'YelpCamp/ouakg040vpsqphifjbbk',
                }
            ],
            price: randPrice,
            description: `Lorem ipsum dolor sit amet consectetur, adipisicing elit. Quidem velit, aperiam iure tempora rerum beatae libero odio laboriosam nisi vel dicta dolore eum consequatur eveniet provident in consectetur quibusdam ullam.`
        })
        await city.save();
    }
}

seedDB().then(() => {
    console.log("Seeding complete. Closing connection.");
    mongoose.connection.close();
})
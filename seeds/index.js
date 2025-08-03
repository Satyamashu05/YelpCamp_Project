const mongoose = require('mongoose');
const cities = require('./cities');
const { descriptors, places } = require('./seedHelpers');
const Campground = require('../models/campground');

mongoose.connect('mongodb://127.0.0.1:27017/yelp-camp')
    .then(() => console.log("Database connected"))
    .catch((err) => console.log("Error connecting to mongoose,", err));

const sample = array => array[Math.floor(Math.random() * array.length)]; //It generates random indexed elements

const seedDB = async () => {
    await Campground.deleteMany({});
    for (let i = 0; i < 300; i++) {
        let random1000 = Math.floor(Math.random() * 1000);
        let randPrice = Math.floor(Math.random() * 100), num = Math.random();
        const city = new Campground({
            author: '6883765312e85293dd2e4296',
            title: `${sample(descriptors)} ${sample(places)}`,
            location: `${cities[random1000].city}, ${cities[random1000].state}`,
            geometry:{
                type:'Point',
                coordinates:[cities[random1000].longitude,cities[random1000].latitude]
            },
            images: [
                {
                    url: 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753900347/YelpCamp/dle0fxtdh404kawvv9bn.jpg',
                    filename: 'YelpCamp/dle0fxtdh404kawvv9bn',   
                },
                {
                    url: 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753900351/YelpCamp/wtiwunh1rfgmw9ixmp9h.jpg',
                    filename: 'YelpCamp/wtiwunh1rfgmw9ixmp9h',
                }
            ],
            price: randPrice,
            description: `Lorem ipsum dolor sit amet consectetur, adipisicing elit. Quidem velit, aperiam iure tempora rerum beatae libero odio laboriosam nisi vel dicta dolore eum consequatur eveniet provident in consectetur quibusdam ullam.`
        })
        await city.save();
    }
}

seedDB().then(() => {
    mongoose.connection.close();
})
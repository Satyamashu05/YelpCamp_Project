const mongoose = require('mongoose');
const Review = require('./review')
const Schema = mongoose.Schema;


// https://res.cloudinary.com/douqbebwk/image/upload/w_300/v1600113904/YelpCamp/gxgle1ovzd2f3dgcpass.png

const ImageSchema = new Schema({
    url: String,
    filename: String
});

ImageSchema.virtual('thumbnail').get(function () {
    return this.url.replace('/upload', '/upload/w_200');
});

const opts = { toJSON: { virtuals: true } }
const CampgroundSchema = new Schema({
    title: String,
    images: [ImageSchema],
    price: Number,
    description: String,
    location: String,
    geometry: {
        type: {
            type: String,
            enum: ['Point'],
            required: true
        },
        coordinates: {
            type: [Number],
            required: true
        }
    },
    author: {
        type: Schema.Types.ObjectId,
        ref: 'User'
    },
    reviews: [
        {
            type: Schema.Types.ObjectId,
            ref: 'Review'
        }
    ]
},opts);

CampgroundSchema.virtual('properties.popUpMarkUp').get(function(){
    return `
        <div style="font-family: Arial, sans-serif; padding: 8px;">
            <strong>
                <a href="/campgrounds/${this._id}" 
                   style="color: #2563eb; 
                          text-decoration: none; 
                          font-weight: 600; 
                          font-size: 16px;
                          transition: color 0.2s ease;"
                   onmouseover="this.style.color='#1d4ed8'; this.style.textDecoration='underline';"
                   onmouseout="this.style.color='#2563eb'; this.style.textDecoration='none';">
                    ${this.title}
                </a>
            </strong>
            <p style="margin: 8px 0 0 0; 
                      color: #6b7280; 
                      font-size: 14px; 
                      line-height: 1.4;">
                ${this.description.substring(0,20)}...
            </p>
        </div>
    `;
});

CampgroundSchema.post('findOneAndDelete', async function (doc) {
    if (doc) {
        await Review.deleteMany({
            _id: {
                $in: doc.reviews
            }
        })
    }
})

module.exports = mongoose.model('Campground', CampgroundSchema);
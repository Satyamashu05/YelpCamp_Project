const Campground = require('../models/campground');
const Review = require('../models/review');

module.exports.postReview = async (req, res) => {
    const campground = await Campground.findById(req.params.campid);;
    const review = new Review(req.body.review);
    review.author = req.user._id;
    campground.reviews.push(review);
    await review.save();
    await campground.save();
    console.log(review);
    req.flash('success', 'Successfully added a new review!!');
    res.redirect(`/campgrounds/${campground._id}`);
}

module.exports.editReview = async (req, res) => {
    const { campid, reviewid } = req.params;
    const { body, rating } = req.body.review;
    await Review.findByIdAndUpdate(reviewid, { body, rating });
    req.flash('success', 'Successfully edited the review!');
    res.redirect(`/campgrounds/${campid}`);
}

module.exports.deleteReview = async (req, res) => {
    const { campid, reviewid } = req.params;
    await Campground.findByIdAndUpdate(campid, { $pull: { reviews: reviewid } });
    await Review.findByIdAndDelete(reviewid);
    req.flash('success', 'Successfully deleted review!!');
    res.redirect(`/campgrounds/${campid}`);
}
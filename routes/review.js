const express = require('express');
const router = express.Router({mergeParams:true});
const catchAsync = require('../utils/catchAsync');
const {isLoggedIn, validateReview, isReviewAuthor} = require('../middleware');
const reviews = require('../controllers/review');

router.post('/',isLoggedIn , validateReview, catchAsync(reviews.postReview));

router.put('/:reviewid/edit',isLoggedIn, isReviewAuthor,catchAsync(reviews.editReview));

router.delete('/:reviewid', isLoggedIn, isReviewAuthor,catchAsync(reviews.deleteReview));

module.exports = router;
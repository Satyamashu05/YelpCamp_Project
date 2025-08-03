const express = require('express');
const router = express.Router();
const catchAsync = require('../utils/catchAsync');
const passport = require('passport');
const { storeReturnTo } = require('../middleware');
const users = require('../controllers/users');
const { route } = require('./campground');

router.route('/register')
    .get(users.renderRegisterForm)
    .post(catchAsync(users.registerNewUser))

router.route('/login')
    .get(users.renderLoginForm)
    .post(// use the storeReturnTo middleware to save the returnTo value from session to res.locals
        storeReturnTo,
        // passport.authenticate logs the user in and clears req.session
        passport.authenticate('local', { failureFlash: true, failureRedirect: '/login' }),
        // Now we can use res.locals.returnTo to redirect the user after login
        users.loginUser)

router.get('/logout', users.logoutUser);

module.exports = router;

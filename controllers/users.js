const User = require('../models/user');

module.exports.renderRegisterForm = (req, res) => {
    res.render('users/register');
}

module.exports.registerNewUser = async (req, res) => {
    try {
        const { username, email, password } = req.body;
        const user = new User({ username, email });
        const registerdUser = await User.register(user, password);
        req.login(registerdUser, err => {
            if (err) return next(err);
            req.flash('success', "Welcome to the Yelp-camp");
            res.redirect('/campgrounds');
        })
    } catch (e) {
        req.flash('error', e.message);
        res.redirect('/register');
    }
}

module.exports.renderLoginForm = (req, res) => {
    res.render('users/login');
}

module.exports.loginUser =  (req, res) => {
        req.flash('success', 'Welcome back!');
        const redirectUrl = res.locals.returnTo || '/campgrounds'; // update this line to use res.locals.returnTo now
        let finalRedirectUrl = redirectUrl;
        if (redirectUrl.includes('/reviews')) {
            finalRedirectUrl = redirectUrl.split('/reviews')[0];
        }
        res.redirect(finalRedirectUrl);
}

module.exports.logoutUser =  (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);
        req.flash('success', 'Good Bye!!')
        res.redirect('/');
    })
}
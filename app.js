if (process.env.NODE_ENV !== "production") {
    require('dotenv').config();
}
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const ejsMate = require('ejs-mate');
const catchAsync = require('./utils/catchAsync');
const ExpressError = require('./utils/ExpressError');
const sanitizeV5 = require('./utils/mongoSanitizeV5.js');

const session = require('express-session');
const MongoStore = require('connect-mongo');
const methodOverride = require('method-override')
const flash = require('connect-flash');
const passport = require('passport');
const LocalStrategy = require('passport-local');
const User = require('./models/user');

const userRoutes = require('./routes/user');
const campgroundRoutes = require('./routes/campground');
const reviewRoutes = require('./routes/review');
const helmet = require('helmet');
const dbUrl = process.env.DB_URL ||'mongodb://127.0.0.1:27017/yelp-camp';
const port = process.env.PORT || 3000;

// Connect to MongoDB
const connectDB = async () => {
    try {
        await mongoose.connect(dbUrl);
        console.log("Database connected:", dbUrl.includes("mongodb+srv") ? "MongoDB Atlas" : "Local MongoDB");
    } catch (err) {
        console.error("MongoDB connection error:", err);
        process.exit(1); // Exit if database connection fails
    }
};

const app = express();
app.set('query parser', 'extended');
app.engine('ejs', ejsMate);
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, 'views'));
app.use(sanitizeV5({ replaceWith: '_' }));

app.use(helmet({
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: {
        policy: "cross-origin"
    }
}));  // Enable all helmet middleware first
app.use(express.urlencoded({ extended: true }));
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'public')));

const store = MongoStore.create({
    mongoUrl: dbUrl,
    touchAfter: 24 * 60 * 60,
    crypto: {
        secret: process.env.SECRET || 'thisshouldbeabettersecret'
    },
    ttl: 14 * 24 * 60 * 60, // = 14 days
    autoRemove: 'native'     // Default
});

const sessionConfig = {
    store,
    name: 'session',
    secret: process.env.SECRET || 'thisshouldbeabettersecret',
    resave: false,
    saveUninitialized: true,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production', // Only use secure in production
        expires: Date.now() + 1000 * 60 * 60 * 24 * 7,
        maxAge: 1000 * 60 * 60 * 24 * 7
    }
}

app.use(session(sessionConfig));
app.use(flash());
const scriptSrcUrls = [
    "https://stackpath.bootstrapcdn.com/",
    "https://kit.fontawesome.com/",
    "https://cdnjs.cloudflare.com/",
    "https://cdn.jsdelivr.net",
    "https://cdn.maptiler.com/",
    "https://cdn.jsdelivr.net/npm/@popperjs/core@2.9.2/dist/umd/popper.min.js",
    "https://cdn.jsdelivr.net/npm/bootstrap@5.0.2/dist/js/bootstrap.min.js"
];
const styleSrcUrls = [
    "https://kit-free.fontawesome.com/",
    "https://stackpath.bootstrapcdn.com/",
    "https://fonts.googleapis.com/",
    "https://use.fontawesome.com/",
    "https://cdn.jsdelivr.net",
    "https://cdn.maptiler.com/",
    "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/",
    "https://cdn.jsdelivr.net/npm/bootstrap@5.0.2/dist/css/bootstrap.min.css"
];
const connectSrcUrls = [
    "https://api.maptiler.com/",
    "https://api.cloudinary.com/",
    "https://*.tiles.mapbox.com",
    "https://api.mapbox.com",
    "https://events.mapbox.com",
    "https://cdn.jsdelivr.net", // Add this line!
];

const fontSrcUrls = [
    "https://fonts.gstatic.com/",
    "https://cdnjs.cloudflare.com/",
    "https://use.fontawesome.com/"
];
app.use(
    helmet.contentSecurityPolicy({
        directives: {
            defaultSrc: [],
            connectSrc: ["'self'", ...connectSrcUrls],
            scriptSrc: ["'unsafe-inline'", "'self'", ...scriptSrcUrls],
            styleSrc: ["'self'", "'unsafe-inline'", ...styleSrcUrls],
            workerSrc: ["'self'", "blob:"],
            objectSrc: [],
            imgSrc: [
                "'self'",
                "blob:",
                "data:",
                "https://res.cloudinary.com/", // Add this line back in!
                "https://images.unsplash.com/",
                "https://api.maptiler.com/",
                "https://source.unsplash.com/",
            ],
            fontSrc: ["'self'", ...fontSrcUrls],
        },
    })
);

app.use(passport.initialize()); // initializes passport
app.use(passport.session());    // allows persistent login sessions

passport.use(new LocalStrategy(User.authenticate())); // sets up strategy

passport.serializeUser(User.serializeUser());         // tells how to serialize user into session
passport.deserializeUser(User.deserializeUser());     // tells how to deserialize user from session

app.use((req, res, next) => {
    res.locals.currentUser = req.user;
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    next();
})

app.get('/', (req, res) => {
    // Query parameters come from req.query, not req.params
    console.log('Query parameters:', req.query);  // This will show {food: 'milk'} for /?food=milk
    res.render('home');
})

// app.get('/fakeUser',async(req,res)=>{
//     const user = new User({email:"abc@gmail.com", username:"AshuBCD"});
//     const newUser = await User.register(user,'abcde');
//     console.log("hello",newUser);
//     res.send(newUser);
// })

app.use('/', userRoutes);
app.use('/campgrounds', campgroundRoutes);
app.use('/campgrounds/:campid/reviews', reviewRoutes);

// 404 handler - must be after all other routes
app.use((req, res, next) => {
    next(new ExpressError('Page Not Found', 404));
})

app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    const { statusCode = 500 } = err;
    if (!err.message) err.message = "Oh No, Something Went Wrong!";
    res.status(statusCode).render('error', { err });
});

// Start server only after database connection
const startServer = async () => {
    try {
        await connectDB();
        app.listen(port, () => {
            console.log(`App is listening at port ${port}..`);
        });
    } catch (err) {
        console.error("Failed to start server:", err);
        process.exit(1);
    }
};

startServer();
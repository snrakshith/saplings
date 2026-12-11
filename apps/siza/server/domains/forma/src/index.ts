import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import {startMongoDrain} from '../../../src/workspace-events.cjs';
import Form from './models/Form';
import Response from './models/Response';
import formRoutes from './routes/formRoutes';
import responseRoutes from './routes/responseRoutes';

dotenv.config();

const app = express();
if (process.env.SIZA_INTERNAL === '1') app.set('trust proxy', 'loopback');
const PORT = Number(process.env.PORT || 5000);

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/forms', formRoutes);
app.use('/api/responses', responseRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ message: 'Server is running!' });
});

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/typeform-clone')
  .then(() => {
    console.log('Connected to MongoDB');
    startMongoDrain(Form);startMongoDrain(Response);
    app.listen(PORT, process.env.HOST || '0.0.0.0', () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('MongoDB connection error:', error);
  });

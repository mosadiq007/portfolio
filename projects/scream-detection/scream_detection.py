import os
import librosa
import numpy as np
import sounddevice as sd
import joblib
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestClassifier
import threading
import time
import datetime

# Constants
RATE = 22050
FEATURES_COUNT = 40
SCREAM_PATH = "data/screaming"
NON_SCREAM_PATH = "data/not_screaming"
PREDICTION_INTERVAL = 5  # Time interval in seconds for predictions
RETRAIN_THRESHOLD = 10  # Retrain after every 10 predictions

# Global Variables
model = None
scaler = None
model_lock = threading.Lock()
prediction_counter = 0
total_predictions = 0
correct_predictions = 0
background_thread = None


# Load model and scaler with error handling
def load_model():
    global model, scaler
    try:
        model = joblib.load("scream_model.pkl")
        scaler = joblib.load("scaler.pkl")
        print("Model and scaler loaded successfully.")
    except FileNotFoundError:
        model, scaler = None, None
        print("Model and scaler not found. Training is required.")
    except Exception as e:
        print(f"Error loading model/scaler: {e}")


# Feature extraction in a background thread to optimize latency
def extract_audio_features_background(y, callback):
    try:
        features, _ = extract_audio_features(y)
        callback(features)
    except Exception as e:
        print(f"Error during feature extraction: {e}")
        callback(None)


# Feature extraction function
def extract_audio_features(y):
    if np.sum(np.abs(y)) == 0:
        return np.zeros(FEATURES_COUNT), 0

    mfccs = librosa.feature.mfcc(y=y, sr=RATE, n_mfcc=13)
    spectral_contrast = librosa.feature.spectral_contrast(y=y, sr=RATE)
    chroma = librosa.feature.chroma_stft(y=y, sr=RATE)
    zero_crossing_rate = librosa.feature.zero_crossing_rate(y)
    spectral_centroid = librosa.feature.spectral_centroid(y=y, sr=RATE)
    spectral_bandwidth = librosa.feature.spectral_bandwidth(y=y, sr=RATE)
    rmse = librosa.feature.rms(y=y)
    spectral_rolloff = librosa.feature.spectral_rolloff(y=y, sr=RATE)
    onset_env = librosa.onset.onset_strength(y=y, sr=RATE)
    tempo, _ = librosa.beat.beat_track(onset_envelope=onset_env, sr=RATE)

    features = np.hstack([
        np.mean(mfccs, axis=1),
        np.mean(spectral_contrast, axis=1),
        np.mean(chroma, axis=1),
        np.mean(zero_crossing_rate),
        np.mean(spectral_centroid),
        np.mean(spectral_bandwidth),
        np.mean(rmse),
        np.mean(spectral_rolloff),
        tempo
    ])
    return features, np.mean(rmse)


# Load and process dataset with error handling and file logging
def load_and_process_dataset(scream_path, non_scream_path):
    features, labels = [], []
    for path, label in [(scream_path, 1), (non_scream_path, 0)]:
        label_name = "Scream" if label == 1 else "Non-Scream"
        for file_name in os.listdir(path):
            file_path = os.path.join(path, file_name)
            try:
                print(f"Loading file: {file_path} - Label: {label_name}")
                y, _ = librosa.load(file_path, sr=RATE)
                feature, _ = extract_audio_features(y)
                features.append(feature)
                labels.append(label)
            except Exception as e:
                print(f"Error loading {file_path}: {e}")
    return np.array(features), np.array(labels)


# Train model with exception handling and model versioning
def train_model(features, labels):
    global model, scaler
    try:
        scaler = StandardScaler()
        scaled_features = scaler.fit_transform(features)
        model = RandomForestClassifier(n_estimators=100)
        model.fit(scaled_features, labels)

        # Save model with timestamp versioning
        timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        model_file = f"scream_model_{timestamp}.pkl"
        scaler_file = f"scaler_{timestamp}.pkl"

        with model_lock:
            joblib.dump(model, model_file)
            joblib.dump(scaler, scaler_file)
            # Latest version, used by load_model()
            joblib.dump(model, "scream_model.pkl")
            joblib.dump(scaler, "scaler.pkl")
        print(f"Model retrained and saved as {model_file}.")
    except Exception as e:
        print(f"Error during model training: {e}")


# Retrain model in the background after a set number of predictions
def retrain_in_background():
    global prediction_counter
    while True:
        if prediction_counter >= RETRAIN_THRESHOLD:
            print("Retraining triggered after 10 predictions.")
            prediction_counter = 0
            features, labels = load_and_process_dataset(SCREAM_PATH, NON_SCREAM_PATH)
            train_model(features, labels)
        time.sleep(60 * 1)  # Check every minute if retraining is needed


# Record audio with exception handling
def record_audio(duration=PREDICTION_INTERVAL):
    try:
        print(f"Recording for {duration} seconds...")
        audio = sd.rec(int(duration * RATE), samplerate=RATE, channels=1)
        sd.wait()
        return audio.flatten()
    except Exception as e:
        print(f"Error during audio recording: {e}")
        return None


# Predict scream with model and handle exceptions
def predict_scream():
    global prediction_counter, total_predictions, correct_predictions
    audio_data = record_audio()
    if audio_data is None:
        print("Failed to record audio.")
        return

    # Use background thread to extract features
    extract_audio_features_background(audio_data, lambda features: process_prediction(features))


# Handle prediction and feedback
def process_prediction(features):
    if features is None:
        print("Failed to extract features from audio.")
        return

    global prediction_counter, total_predictions, correct_predictions
    try:
        with model_lock:
            scaled_features = scaler.transform([features])
            prediction = model.predict(scaled_features)

        total_predictions += 1
        result = "Scream detected!" if prediction == 1 else "No scream detected."
        print(result)

        feedback = input("Was the prediction correct? (y/n): ").strip().lower()
        if feedback == 'y':
            correct_predictions += 1

        accuracy = (correct_predictions / total_predictions) * 100
        print(f"Current Prediction Accuracy: {accuracy:.2f}%")

        prediction_counter += 1
    except Exception as e:
        print(f"Error during prediction: {e}")


# Main function with user input validation
if __name__ == "__main__":
    user_choice = input("Do you want to (L)oad or (T)rain a model? ").strip().upper()

    while user_choice not in ['L', 'T']:
        print("Invalid input. Please enter 'L' to load or 'T' to train.")
        user_choice = input("Do you want to (L)oad or (T)rain a model? ").strip().upper()

    if user_choice == 'L':
        load_model()

    if user_choice == 'T' or model is None:
        features, labels = load_and_process_dataset(SCREAM_PATH, NON_SCREAM_PATH)
        train_model(features, labels)
    else:
        print("Model loaded. Proceeding to predictions.")

    # Start background retraining thread
    retraining_thread = threading.Thread(target=retrain_in_background, daemon=True)
    retraining_thread.start()

    while True:
        user_input = input("Press Enter to record and predict (or type 'exit' to quit): ")
        if user_input.lower() == 'exit':
            break
        predict_scream()

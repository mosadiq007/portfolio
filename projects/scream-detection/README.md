# Scream detection

A Python program that records five seconds of audio from the microphone and predicts whether it contains a scream. University project, 2024.

## How it works

1. Extracts audio features with librosa (MFCCs, spectral contrast, chroma and others).
2. Scales them and trains a random forest classifier with scikit-learn.
3. Records live audio, prints the prediction and asks whether it was correct.
4. Retrains in the background after every 10 predictions.

## Running it

    pip install librosa numpy sounddevice joblib scikit-learn
    python scream_detection.py

The training recordings are not included. Put your own audio files in `data/screaming` and `data/not_screaming`, then choose `T` to train a model.

## Browser demo

The `web` folder runs the trained model in the browser, without a server:

- `scream-model.js` calculates the same 38 features as `extract_audio_features()` and runs the random forest.
- `model.bin` and `model.json` contain the forest and scaler exported from scikit-learn.
- `recorder.js` reads the microphone.

On 39 five-second clips from the training recordings, the browser and Python versions gave the same answer every time, with probabilities at most 0.01 apart. This checks that the two versions match, not how accurate the model is.

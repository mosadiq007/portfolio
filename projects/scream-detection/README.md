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

On 39 five-second clips from the training recordings, the browser and Python versions of the features and forest gave the same answer every time, with probabilities at most 0.01 apart.

The demo makes two changes that the Python program does not have: it brings every recording to the same loudness, and it counts a score above 0.4 as a scream instead of 0.5.

## Results

Five-fold cross-validation on 3,487 recordings (860 screams), tested on the first five seconds of each, averaged over three runs:

| Version | Screams found | False alarms |
| --- | --- | --- |
| Limit 0.5, original loudness | 46% | 5% |
| Limit 0.5, 20 dB quieter (one run) | 31% | 2% |
| Limit 0.4, loudness levelled (the demo) | 64% | 12% |

The limit was chosen on the same recordings, so results on new data may be slightly worse. The model in the demo was trained on all recordings.

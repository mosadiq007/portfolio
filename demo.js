// Microphone demo for the scream detection project.
// It records five seconds, like the Python program, and asks the trained model.
// The audio stays in the browser: it is never stored or sent anywhere.

const demo = document.querySelector(".demo");
const demoText = demo.dataset;
const demoButton = demo.querySelector("button");
const demoStatus = demo.querySelector(".demo-status");
const demoCanvas = demo.querySelector("canvas");
const demoContext = demoCanvas.getContext("2d");

const MODEL_FOLDER = "projects/scream-detection/web/";
const RECORD_SECONDS = 5;
const SCREAM_LIMIT = 0.4; // chosen by testing on clips the model had not seen, see the case study
const SILENCE = 0.0003;

let loadedModel = null;
let recording = null;

function showStatus(state, text = demoText[state]) {
    demo.dataset.state = state;
    if (demoStatus.textContent !== text) demoStatus.textContent = text;
}

function drawSound(samples) {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = demoCanvas.clientWidth;
    const height = demoCanvas.clientHeight;
    if (demoCanvas.width !== Math.round(width * scale) || demoCanvas.height !== Math.round(height * scale)) {
        demoCanvas.width = Math.round(width * scale);
        demoCanvas.height = Math.round(height * scale);
    }
    demoContext.setTransform(scale, 0, 0, scale, 0, 0);
    demoContext.clearRect(0, 0, width, height);
    demoContext.fillStyle = getComputedStyle(demoCanvas).color;

    // One bar for each short part of the five seconds, as in an audio editor
    const bars = Math.floor(width / 5);
    for (let bar = 0; bar < bars; bar++) {
        let peak = 0;
        if (samples) {
            const from = Math.floor((bar / bars) * samples.length);
            const to = Math.floor(((bar + 1) / bars) * samples.length);
            for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(samples[i]));
        }
        const size = Math.max(2, Math.tanh(peak * 2.5) * height);
        demoContext.fillRect(bar * 5, (height - size) / 2, 3, size);
    }
}

function getModel() {
    if (!loadedModel) {
        loadedModel = ScreamModel.load(MODEL_FOLDER);
        loadedModel.catch(() => { loadedModel = null; });
    }
    return loadedModel;
}

function closeMicrophone() {
    if (!recording) return;
    cancelAnimationFrame(recording.frame);
    recording.stream.getTracks().forEach((track) => track.stop());
    recording.audio.close();
    recording = null;
}

function cancelRecording() {
    if (!recording) return;
    const { reject } = recording;
    closeMicrophone();
    reject(new DOMException("Recording cancelled", "AbortError"));
}

// Resolves with five seconds of sound at the microphone's own sample rate
async function record() {
    const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const audio = new AudioContext();
    try {
        await audio.resume();
        await audio.audioWorklet.addModule(`${MODEL_FOLDER}recorder.js`);
    } catch (error) {
        stream.getTracks().forEach((track) => track.stop());
        audio.close();
        throw error;
    }

    return new Promise((resolve, reject) => {
        const rate = audio.sampleRate;
        const samples = new Float32Array(Math.round(RECORD_SECONDS * rate));
        const node = new AudioWorkletNode(audio, "recorder", { numberOfOutputs: 0 });
        let filled = 0;

        recording = { stream, audio, reject, frame: 0 };
        stream.getAudioTracks()[0].addEventListener("ended", cancelRecording);

        node.port.onmessage = ({ data }) => {
            if (!recording) return;
            samples.set(data.subarray(0, samples.length - filled), filled);
            filled = Math.min(filled + data.length, samples.length);
            if (filled === samples.length) {
                closeMicrophone();
                resolve({ samples, rate });
            }
        };
        audio.createMediaStreamSource(stream).connect(node);

        const update = () => {
            if (!recording) return;
            drawSound(samples);
            const left = Math.max(1, Math.ceil(RECORD_SECONDS - filled / rate));
            showStatus("recording", `${demoText.recording} ${left}`);
            recording.frame = requestAnimationFrame(update);
        };
        update();
    });
}

// The model was trained on sound at 22,050 Hz
async function resample({ samples, rate }) {
    const offline = new OfflineAudioContext(1, RECORD_SECONDS * ScreamModel.RATE, ScreamModel.RATE);
    const buffer = offline.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0);
}

async function runDemo() {
    demoButton.disabled = true;
    showStatus("waiting");
    try {
        const model = getModel();
        model.catch(() => {});
        const sound = await record();
        drawSound(sound.samples);
        showStatus("thinking");
        const predict = await model;
        const samples = await resample(sound);
        await new Promise((resolve) => setTimeout(resolve, 50)); // let the page show the message first

        if (ScreamModel.loudness(samples) < SILENCE) {
            showStatus("silent");
        } else {
            const probability = predict(ScreamModel.features(ScreamModel.level(samples)));
            const state = probability > SCREAM_LIMIT ? "scream" : "calm";
            showStatus(state, `${demoText[state]} (${demoText.chance} ${Math.round(probability * 100)}\u00a0%, ${demoText.limit} ${SCREAM_LIMIT * 100}\u00a0%)`);
            drawSound(sound.samples); // again, in the colour of the result
        }
    } catch (error) {
        closeMicrophone();
        if (error.name === "AbortError") showStatus("idle");
        else showStatus(error.name === "NotAllowedError" ? "denied" : "failed");
    }
    demoButton.textContent = demoText.again;
    demoButton.disabled = false;
}

demoButton.addEventListener("click", runDemo);

// Never keep listening in the background
document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelRecording();
});
window.addEventListener("pagehide", cancelRecording);

if (navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode) {
    demo.hidden = false;
    const redraw = () => {
        if (demo.dataset.state === "idle") drawSound(null);
    };
    new ResizeObserver(redraw).observe(demoCanvas);
    new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ["data-theme"] });
}

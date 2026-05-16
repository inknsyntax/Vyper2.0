const elements = {
    mediaStage: document.getElementById("mediaStage"),
    sourceImage: document.getElementById("sourceImage"),
    focusReticle: document.getElementById("focusReticle"),
    stageMeta: document.getElementById("stageMeta"),
    dropHint: document.getElementById("dropHint"),
    previewCanvas: document.getElementById("previewCanvas"),
    imageUpload: document.getElementById("imageUpload"),
    pasteButton: document.getElementById("pasteButton"),
    resetButton: document.getElementById("resetButton"),
    exportButton: document.getElementById("exportButton"),
    ocrButton: document.getElementById("ocrButton"),
    ocrStatus: document.getElementById("ocrStatus"),
    ocrResult: document.getElementById("ocrResult"),
    zoomRange: document.getElementById("zoomRange"),
    brightnessRange: document.getElementById("brightnessRange"),
    contrastRange: document.getElementById("contrastRange"),
    sharpenRange: document.getElementById("sharpenRange"),
    zoomValue: document.getElementById("zoomValue"),
    brightnessValue: document.getElementById("brightnessValue"),
    contrastValue: document.getElementById("contrastValue"),
    sharpenValue: document.getElementById("sharpenValue"),
};

const previewContext = elements.previewCanvas.getContext("2d", { willReadFrequently: true });

const state = {
    zoom: 4.2,
    brightness: 4,
    contrast: 118,
    sharpen: 0,
    focusX: 0.54,
    focusY: 0.42,
    dragging: false,
    hasImage: false,
    imageLabel: "Built-in sample frame",
    renderRect: { x: 0, y: 0, width: 0, height: 0 },
    lastCrop: null,
    renderQueued: false,
    ocrBusy: false,
};

let tesseractLoader;

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

function formatSignedNumber(value) {
    return value > 0 ? `+${value}` : `${value}`;
}

function updateControlLabels() {
    elements.zoomValue.textContent = `${state.zoom.toFixed(1)}x`;
    elements.brightnessValue.textContent = formatSignedNumber(state.brightness);
    elements.contrastValue.textContent = `${state.contrast}%`;
    elements.sharpenValue.textContent = `${state.sharpen}%`;
}

function getCssFilter() {
    return `brightness(${100 + state.brightness}%) contrast(${state.contrast}%) saturate(104%)`;
}

function createSampleFrame() {
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
            <defs>
                <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stop-color="#19202a"/>
                    <stop offset="58%" stop-color="#0f1722"/>
                    <stop offset="100%" stop-color="#0a0d13"/>
                </linearGradient>
                <linearGradient id="floor" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0%" stop-color="#151b24"/>
                    <stop offset="100%" stop-color="#0d1219"/>
                </linearGradient>
            </defs>
            <rect width="1600" height="900" fill="url(#sky)"/>
            <circle cx="1220" cy="160" r="160" fill="rgba(244,179,93,0.11)"/>
            <circle cx="260" cy="180" r="220" fill="rgba(139,198,255,0.08)"/>
            <rect y="560" width="1600" height="340" fill="url(#floor)"/>
            <rect x="1060" y="130" width="360" height="220" rx="20" fill="#f1d9a4"/>
            <text x="1100" y="220" font-size="64" font-family="Arial, sans-serif" fill="#14202b" font-weight="700">TRACK 7</text>
            <text x="1100" y="292" font-size="34" font-family="Arial, sans-serif" fill="#1c2732">23:18 NORTHBOUND</text>
            <rect x="188" y="592" width="486" height="152" rx="18" fill="#f7f1df"/>
            <text x="226" y="682" font-size="72" font-family="Arial, sans-serif" fill="#18202a" font-weight="700">GATE K92-14</text>
            <rect x="624" y="344" width="292" height="110" rx="14" fill="#dce6ef"/>
            <text x="660" y="416" font-size="48" font-family="Arial, sans-serif" fill="#15222d" font-weight="700">ROOM 12B</text>
            <rect x="920" y="560" width="290" height="170" rx="18" fill="#f2e9cf"/>
            <text x="954" y="632" font-size="38" font-family="Arial, sans-serif" fill="#101923" font-weight="700">CALL LENA</text>
            <text x="954" y="680" font-size="46" font-family="Arial, sans-serif" fill="#101923" font-weight="700">555-0194</text>
            <rect x="1280" y="580" width="160" height="94" rx="12" fill="#eff4f8"/>
            <text x="1308" y="642" font-size="48" font-family="Arial, sans-serif" fill="#101923" font-weight="700">C4</text>
            <rect x="76" y="162" width="236" height="110" rx="18" fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.2)"/>
            <text x="110" y="232" font-size="42" font-family="Arial, sans-serif" fill="#f0f5fb" font-weight="700">LEVEL 03</text>
            <path d="M0 640 H1600" stroke="rgba(255,255,255,0.08)" stroke-width="2"/>
            <path d="M0 708 H1600" stroke="rgba(255,255,255,0.06)" stroke-width="2"/>
            <rect x="420" y="490" width="126" height="240" rx="24" fill="#0b1016"/>
            <rect x="520" y="470" width="80" height="260" rx="18" fill="#121a25"/>
            <rect x="710" y="456" width="118" height="274" rx="18" fill="#111823"/>
            <rect x="1250" y="426" width="118" height="304" rx="18" fill="#111823"/>
        </svg>
    `;

    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function queueRender() {
    if (state.renderQueued) {
        return;
    }

    state.renderQueued = true;
    requestAnimationFrame(() => {
        state.renderQueued = false;
        renderInspector();
    });
}

function computeRenderRect() {
    const stageWidth = elements.mediaStage.clientWidth;
    const stageHeight = elements.mediaStage.clientHeight;
    const imageAspect = elements.sourceImage.naturalWidth / elements.sourceImage.naturalHeight;
    const stageAspect = stageWidth / stageHeight;

    let width = 0;
    let height = 0;
    let x = 0;
    let y = 0;

    if (imageAspect > stageAspect) {
        width = stageWidth;
        height = width / imageAspect;
        y = (stageHeight - height) / 2;
    } else {
        height = stageHeight;
        width = height * imageAspect;
        x = (stageWidth - width) / 2;
    }

    state.renderRect = { x, y, width, height };
}

function getCropRect() {
    const aspect = 16 / 9;
    const naturalWidth = elements.sourceImage.naturalWidth;
    const naturalHeight = elements.sourceImage.naturalHeight;
    const maxWidthFromHeight = naturalHeight * aspect;
    const desiredWidth = clamp(naturalWidth / state.zoom, 140, naturalWidth);
    const cropWidth = Math.round(Math.min(desiredWidth, maxWidthFromHeight, naturalWidth));
    const cropHeight = Math.round(cropWidth / aspect);

    const centerX = state.focusX * naturalWidth;
    const centerY = state.focusY * naturalHeight;

    const x = Math.round(clamp(centerX - cropWidth / 2, 0, naturalWidth - cropWidth));
    const y = Math.round(clamp(centerY - cropHeight / 2, 0, naturalHeight - cropHeight));

    return { x, y, width: cropWidth, height: cropHeight };
}

function positionReticle(crop) {
    const { x, y, width, height } = crop;
    const left = state.renderRect.x + (x / elements.sourceImage.naturalWidth) * state.renderRect.width;
    const top = state.renderRect.y + (y / elements.sourceImage.naturalHeight) * state.renderRect.height;
    const displayWidth = (width / elements.sourceImage.naturalWidth) * state.renderRect.width;
    const displayHeight = (height / elements.sourceImage.naturalHeight) * state.renderRect.height;

    elements.focusReticle.style.left = `${left}px`;
    elements.focusReticle.style.top = `${top}px`;
    elements.focusReticle.style.width = `${displayWidth}px`;
    elements.focusReticle.style.height = `${displayHeight}px`;
}

function applySharpen(context, width, height, amount) {
    if (amount <= 0) {
        return;
    }

    const sourceData = context.getImageData(0, 0, width, height);
    const input = sourceData.data;
    const output = new Uint8ClampedArray(input.length);
    const strength = 0.6 + amount * 1.6;

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const index = (y * width + x) * 4;

            for (let channel = 0; channel < 3; channel += 1) {
                const center = input[index + channel];
                const leftIndex = (y * width + clamp(x - 1, 0, width - 1)) * 4 + channel;
                const rightIndex = (y * width + clamp(x + 1, 0, width - 1)) * 4 + channel;
                const topIndex = (clamp(y - 1, 0, height - 1) * width + x) * 4 + channel;
                const bottomIndex = (clamp(y + 1, 0, height - 1) * width + x) * 4 + channel;
                const average = (input[leftIndex] + input[rightIndex] + input[topIndex] + input[bottomIndex]) / 4;
                output[index + channel] = clamp(center + (center - average) * strength, 0, 255);
            }

            output[index + 3] = input[index + 3];
        }
    }

    sourceData.data.set(output);
    context.putImageData(sourceData, 0, 0);
}

function renderCropToCanvas(canvas, scaleMultiplier = 1) {
    const crop = getCropRect();
    const width = Math.max(1, Math.round(crop.width * scaleMultiplier));
    const height = Math.max(1, Math.round(crop.height * scaleMultiplier));
    const context = canvas.getContext("2d", { willReadFrequently: true });

    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);
    context.filter = getCssFilter();
    context.drawImage(
        elements.sourceImage,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        width,
        height
    );
    context.filter = "none";

    if (state.sharpen > 0) {
        applySharpen(context, width, height, state.sharpen / 100);
    }

    return crop;
}

function renderPreview() {
    previewContext.clearRect(0, 0, elements.previewCanvas.width, elements.previewCanvas.height);
    previewContext.fillStyle = "#04070d";
    previewContext.fillRect(0, 0, elements.previewCanvas.width, elements.previewCanvas.height);
    previewContext.filter = getCssFilter();
    previewContext.drawImage(
        elements.sourceImage,
        state.lastCrop.x,
        state.lastCrop.y,
        state.lastCrop.width,
        state.lastCrop.height,
        0,
        0,
        elements.previewCanvas.width,
        elements.previewCanvas.height
    );
    previewContext.filter = "none";

    if (state.sharpen > 0) {
        applySharpen(
            previewContext,
            elements.previewCanvas.width,
            elements.previewCanvas.height,
            state.sharpen / 100
        );
    }

    previewContext.strokeStyle = "rgba(244, 179, 93, 0.72)";
    previewContext.lineWidth = 2;
    previewContext.strokeRect(14, 14, elements.previewCanvas.width - 28, elements.previewCanvas.height - 28);
}

function updateStageMeta() {
    const crop = state.lastCrop;
    const focalX = Math.round(state.focusX * 100);
    const focalY = Math.round(state.focusY * 100);
    elements.stageMeta.textContent =
        `${state.imageLabel} | ${elements.sourceImage.naturalWidth} x ${elements.sourceImage.naturalHeight} | ` +
        `focus ${focalX}% / ${focalY}% | crop ${crop.width} x ${crop.height}`;
}

function renderInspector() {
    if (!state.hasImage) {
        return;
    }

    elements.sourceImage.style.filter = getCssFilter();
    computeRenderRect();
    state.lastCrop = getCropRect();
    positionReticle(state.lastCrop);
    renderPreview();
    updateStageMeta();
}

function updateFocusFromPoint(clientX, clientY) {
    if (!state.hasImage || !state.renderRect.width || !state.renderRect.height) {
        return;
    }

    const stageBounds = elements.mediaStage.getBoundingClientRect();
    const x = clientX - stageBounds.left;
    const y = clientY - stageBounds.top;

    const relativeX = clamp((x - state.renderRect.x) / state.renderRect.width, 0, 1);
    const relativeY = clamp((y - state.renderRect.y) / state.renderRect.height, 0, 1);

    state.focusX = relativeX;
    state.focusY = relativeY;
    queueRender();
}

function loadImageSource(source, label) {
    state.imageLabel = label;
    state.hasImage = false;
    elements.sourceImage.src = source;
}

function loadFile(file, fallbackLabel) {
    if (!file || !file.type.startsWith("image/")) {
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        loadImageSource(reader.result, file.name || fallbackLabel);
        elements.ocrResult.textContent = "No extraction yet.";
        elements.ocrStatus.textContent = "Best on high-contrast signs, notes, badges, and subtitles.";
    };
    reader.readAsDataURL(file);
}

function resetControls() {
    state.zoom = 4.2;
    state.brightness = 4;
    state.contrast = 118;
    state.sharpen = 0;
    elements.zoomRange.value = state.zoom;
    elements.brightnessRange.value = state.brightness;
    elements.contrastRange.value = state.contrast;
    elements.sharpenRange.value = state.sharpen;
    updateControlLabels();
    queueRender();
}

function downloadCanvas(canvas) {
    canvas.toBlob((blob) => {
        if (!blob) {
            return;
        }

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "vyper-focus-crop.png";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
}

function loadTesseract() {
    if (window.Tesseract) {
        return Promise.resolve(window.Tesseract);
    }

    if (!tesseractLoader) {
        tesseractLoader = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
            script.onload = () => resolve(window.Tesseract);
            script.onerror = () => reject(new Error("OCR engine failed to load."));
            document.head.appendChild(script);
        });
    }

    return tesseractLoader;
}

async function runOcr() {
    if (state.ocrBusy || !state.hasImage) {
        return;
    }

    state.ocrBusy = true;
    elements.ocrButton.disabled = true;
    elements.ocrStatus.textContent = "Loading OCR engine for the current crop...";
    elements.ocrResult.textContent = "Working...";

    try {
        const Tesseract = await loadTesseract();
        const workingCanvas = document.createElement("canvas");
        renderCropToCanvas(workingCanvas, 1.8);

        const result = await Tesseract.recognize(workingCanvas, "eng");
        const cleanedText = result.data.text.trim();

        elements.ocrResult.textContent = cleanedText || "No readable text detected in this crop.";
        elements.ocrStatus.textContent = cleanedText
            ? `Text extracted from the focused crop. Confidence ${Math.round(result.data.confidence)}%.`
            : "OCR ran successfully, but this crop did not contain readable text.";
    } catch (error) {
        elements.ocrResult.textContent = "OCR unavailable.";
        elements.ocrStatus.textContent =
            "This prototype lazy-loads Tesseract.js from a CDN, so offline or blocked network conditions disable text extraction.";
    } finally {
        state.ocrBusy = false;
        elements.ocrButton.disabled = false;
    }
}

async function pasteFromClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.read) {
        elements.stageMeta.textContent =
            "Clipboard reading is blocked here. Focus the page and paste with Ctrl+V instead.";
        return;
    }

    try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
            const imageType = item.types.find((type) => type.startsWith("image/"));
            if (imageType) {
                const blob = await item.getType(imageType);
                loadFile(blob, "Clipboard image");
                return;
            }
        }

        elements.stageMeta.textContent = "Clipboard loaded, but no image was available.";
    } catch (error) {
        elements.stageMeta.textContent =
            "Clipboard access was denied. Use Ctrl+V while the page is focused or load a file instead.";
    }
}

function bindControls() {
    elements.zoomRange.addEventListener("input", () => {
        state.zoom = Number(elements.zoomRange.value);
        updateControlLabels();
        queueRender();
    });

    elements.brightnessRange.addEventListener("input", () => {
        state.brightness = Number(elements.brightnessRange.value);
        updateControlLabels();
        queueRender();
    });

    elements.contrastRange.addEventListener("input", () => {
        state.contrast = Number(elements.contrastRange.value);
        updateControlLabels();
        queueRender();
    });

    elements.sharpenRange.addEventListener("input", () => {
        state.sharpen = Number(elements.sharpenRange.value);
        updateControlLabels();
        queueRender();
    });

    elements.imageUpload.addEventListener("change", (event) => {
        const [file] = event.target.files || [];
        loadFile(file, "Uploaded frame");
        event.target.value = "";
    });

    elements.resetButton.addEventListener("click", resetControls);
    elements.pasteButton.addEventListener("click", pasteFromClipboard);
    elements.exportButton.addEventListener("click", () => {
        const exportCanvas = document.createElement("canvas");
        renderCropToCanvas(exportCanvas, 1);
        downloadCanvas(exportCanvas);
    });
    elements.ocrButton.addEventListener("click", runOcr);
}

function bindStageInteractions() {
    elements.mediaStage.addEventListener("pointerdown", (event) => {
        state.dragging = true;
        elements.mediaStage.setPointerCapture(event.pointerId);
        updateFocusFromPoint(event.clientX, event.clientY);
    });

    elements.mediaStage.addEventListener("pointermove", (event) => {
        if (event.pointerType === "mouse" || state.dragging) {
            updateFocusFromPoint(event.clientX, event.clientY);
        }
    });

    elements.mediaStage.addEventListener("pointerup", () => {
        state.dragging = false;
    });

    elements.mediaStage.addEventListener("pointerleave", () => {
        state.dragging = false;
    });

    elements.mediaStage.addEventListener("keydown", (event) => {
        const step = event.shiftKey ? 0.03 : 0.012;
        const zoomStep = event.shiftKey ? 0.5 : 0.2;

        if (event.key === "ArrowLeft") {
            state.focusX = clamp(state.focusX - step, 0, 1);
        } else if (event.key === "ArrowRight") {
            state.focusX = clamp(state.focusX + step, 0, 1);
        } else if (event.key === "ArrowUp") {
            state.focusY = clamp(state.focusY - step, 0, 1);
        } else if (event.key === "ArrowDown") {
            state.focusY = clamp(state.focusY + step, 0, 1);
        } else if (event.key === "=" || event.key === "+") {
            state.zoom = clamp(state.zoom + zoomStep, 2, 10);
            elements.zoomRange.value = state.zoom;
            updateControlLabels();
        } else if (event.key === "-" || event.key === "_") {
            state.zoom = clamp(state.zoom - zoomStep, 2, 10);
            elements.zoomRange.value = state.zoom;
            updateControlLabels();
        } else {
            return;
        }

        event.preventDefault();
        queueRender();
    });

    ["dragenter", "dragover"].forEach((eventName) => {
        elements.mediaStage.addEventListener(eventName, (event) => {
            event.preventDefault();
            elements.mediaStage.classList.add("is-dragover");
        });
    });

    ["dragleave", "dragend"].forEach((eventName) => {
        elements.mediaStage.addEventListener(eventName, () => {
            elements.mediaStage.classList.remove("is-dragover");
        });
    });

    elements.mediaStage.addEventListener("drop", (event) => {
        event.preventDefault();
        elements.mediaStage.classList.remove("is-dragover");
        const [file] = event.dataTransfer.files || [];
        loadFile(file, "Dropped frame");
    });
}

function bindPasteShortcut() {
    window.addEventListener("paste", (event) => {
        const file = Array.from(event.clipboardData?.items || [])
            .find((item) => item.type.startsWith("image/"));

        if (file) {
            loadFile(file.getAsFile(), "Clipboard image");
        }
    });
}

function initialize() {
    updateControlLabels();
    bindControls();
    bindStageInteractions();
    bindPasteShortcut();

    elements.sourceImage.addEventListener("load", () => {
        state.hasImage = true;
        queueRender();
    });

    window.addEventListener("resize", queueRender);
    loadImageSource(createSampleFrame(), "Built-in sample frame");
}

initialize();

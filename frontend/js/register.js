document.addEventListener('DOMContentLoaded', () => {
  const { apiRequest, ensureCsrfToken, showAlert, setFieldError, clearAllFieldErrors, wirePasswordToggles } =
    window.GVMC;

  wirePasswordToggles();
  ensureCsrfToken().catch(() => {});

  const form = document.getElementById('register-form');
  const alertEl = document.getElementById('register-alert');
  const submitBtn = document.getElementById('register-submit-btn');
  const submitGateHint = document.getElementById('submit-gate-hint');

  // Camera elements
  const videoEl = document.getElementById('camera-video');
  const previewEl = document.getElementById('captured-preview');
  const placeholderEl = document.getElementById('camera-placeholder');
  const ovalEl = document.getElementById('face-guide-oval');
  const canvasEl = document.getElementById('capture-canvas');
  const startCamBtn = document.getElementById('start-camera-btn');
  const captureBtn = document.getElementById('capture-photo-btn');
  const retakeBtn = document.getElementById('retake-photo-btn');
  const qualityResultsEl = document.getElementById('quality-results');
  const cameraFeedbackEl = document.getElementById('camera-feedback');
  const faceConsentEl = document.getElementById('faceConsent');

  // Password live checklist
  const passwordInput = document.getElementById('password');
  const ruleEls = {
    length: document.querySelector('[data-rule="length"]'),
    upper: document.querySelector('[data-rule="upper"]'),
    lower: document.querySelector('[data-rule="lower"]'),
    digit: document.querySelector('[data-rule="digit"]'),
    special: document.querySelector('[data-rule="special"]'),
  };

  // Modal elements
  const successModal = document.getElementById('registration-success-modal');
  const modalCodeInline = document.getElementById('modal-code-inline');
  const modalCodeValue = document.getElementById('modal-personal-code');
  const copyCodeBtn = document.getElementById('copy-code-btn');
  const sendEmailBtn = document.getElementById('send-email-btn');
  const closeModalBtn = document.getElementById('close-success-modal-btn');
  const emailDeliveryAlert = document.getElementById('email-delivery-alert');

  let mediaStream = null;
  let faceCheckResult = null;
  let currentPersonalCode = '';
  let currentEmailDeliveryToken = '';

  function updateSubmitGate() {
    const passedAllThree = Boolean(
      faceCheckResult &&
        faceCheckResult.status === 'PASSED' &&
        faceCheckResult.lightingPassed &&
        faceCheckResult.sharpnessPassed &&
        faceCheckResult.faceCenteredPassed
    );
    const consentOk = faceConsentEl.checked;
    const ready = passedAllThree && consentOk;

    submitBtn.disabled = !ready;

    if (submitGateHint) {
      if (ready) {
        submitGateHint.textContent = 'Camera verification passed (3/3 criteria). You can now create your account.';
        submitGateHint.style.color = 'var(--green-700)';
      } else if (passedAllThree && !consentOk) {
        submitGateHint.textContent = 'All 3 image-quality criteria passed. Confirm consent above to enable account creation.';
        submitGateHint.style.color = 'var(--amber-700)';
      } else {
        submitGateHint.textContent =
          'Capture a photo that passes all 3 quality criteria (Lighting, Sharpness, Face & Centering) and confirm consent to enable submission.';
        submitGateHint.style.color = 'var(--slate-500)';
      }
    }
  }

  faceConsentEl.addEventListener('change', updateSubmitGate);
  updateSubmitGate();

  function normalizePhone(raw) {
    let digits = String(raw || '').replace(/[\s()-]/g, '');
    if (digits.startsWith('+91') && digits.length === 13) digits = digits.slice(3);
    else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
    else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
    return digits;
  }

  function updatePasswordRules(val) {
    const checks = {
      length: val.length >= 8,
      upper: /[A-Z]/.test(val),
      lower: /[a-z]/.test(val),
      digit: /\d/.test(val),
      special: /[^A-Za-z0-9]/.test(val),
    };
    Object.entries(checks).forEach(([key, ok]) => {
      const el = ruleEls[key];
      if (!el) return;
      el.classList.toggle('met', ok);
      const label = el.textContent.slice(2);
      el.textContent = `${ok ? '✓' : '○'} ${label}`;
    });
  }

  passwordInput.addEventListener('input', (e) => {
    updatePasswordRules(e.target.value);
  });

  function stopCamera() {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    videoEl.srcObject = null;
  }

  window.addEventListener('beforeunload', stopCamera);

  function setQualityPill(id, passed, labelText) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('pass', 'fail');
    el.classList.add(passed ? 'pass' : 'fail');
    el.querySelector('span').textContent = labelText;
  }

  async function startCamera() {
    showAlert(cameraFeedbackEl, '');
    setFieldError('faceVerification', '');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showAlert(
        cameraFeedbackEl,
        'Camera API is unavailable in this browser or context. Use HTTPS or localhost in a modern browser.',
        'error'
      );
      return;
    }

    try {
      stopCamera();
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      videoEl.srcObject = mediaStream;
      await videoEl.play();

      placeholderEl.classList.add('hidden');
      previewEl.classList.add('hidden');
      videoEl.classList.remove('hidden');
      ovalEl.classList.remove('hidden');

      startCamBtn.classList.add('hidden');
      captureBtn.classList.remove('hidden');
      retakeBtn.classList.add('hidden');
      qualityResultsEl.classList.add('hidden');
      faceCheckResult = null;
      updateSubmitGate();
    } catch (err) {
      showAlert(
        cameraFeedbackEl,
        'Camera permission was denied or no camera device was found. Please grant camera access and retry.',
        'error'
      );
    }
  }

  async function analyzeCapturedFrame(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // 1. Compute luminance map, brightness, contrast & skin/foreground distribution
    const totalPixels = w * h;
    const luma = new Float32Array(totalPixels);
    let sumLuma = 0;
    let sumSqLuma = 0;

    let roiPixels = 0;
    let roiSkinPixels = 0;
    let skinWeightedX = 0;
    let skinWeightedY = 0;
    let totalSkinPixels = 0;

    const cx = w * 0.5;
    const cy = h * 0.48;
    const rx = w * 0.24;
    const ry = h * 0.34;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];

        const Y = 0.299 * r + 0.587 * g + 0.114 * b;
        luma[idx] = Y;
        sumLuma += Y;
        sumSqLuma += Y * Y;

        // YCbCr skin-tone range (broad, illumination-tolerant)
        const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const isSkin = Y > 45 && Cb >= 75 && Cb <= 132 && Cr >= 131 && Cr <= 178;

        const normDx = (x - cx) / rx;
        const normDy = (y - cy) / ry;
        const insideOval = normDx * normDx + normDy * normDy <= 1;

        if (insideOval) {
          roiPixels++;
          if (isSkin) roiSkinPixels++;
        }
        if (isSkin) {
          totalSkinPixels++;
          skinWeightedX += x;
          skinWeightedY += y;
        }
      }
    }

    const meanLuma = sumLuma / totalPixels;
    const varianceLuma = Math.max(0, sumSqLuma / totalPixels - meanLuma * meanLuma);
    const stdDevLuma = Math.sqrt(varianceLuma);

    // 2. Compute Laplacian variance inside central region for blur detection
    const xStart = Math.floor(w * 0.25);
    const xEnd = Math.floor(w * 0.75);
    const yStart = Math.floor(h * 0.15);
    const yEnd = Math.floor(h * 0.85);
    let lapSum = 0;
    let lapSqSum = 0;
    let lapCount = 0;

    for (let y = yStart + 1; y < yEnd - 1; y += 2) {
      for (let x = xStart + 1; x < xEnd - 1; x += 2) {
        const c = y * w + x;
        const lap =
          luma[c - w] +
          luma[c + w] +
          luma[c - 1] +
          luma[c + 1] -
          4 * luma[c];
        lapSum += lap;
        lapSqSum += lap * lap;
        lapCount++;
      }
    }

    const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
    const sharpness = lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;

    // 3. Evaluate lighting & sharpness
    const lightingErrors = [];
    if (meanLuma < 50) {
      lightingErrors.push('Lighting is too dark. Move to a well-lit area.');
    } else if (meanLuma > 235) {
      lightingErrors.push('Image is overexposed. Avoid strong backlight or glare.');
    } else if (stdDevLuma < 12) {
      lightingErrors.push('Camera lens appears covered or lacks contrast.');
    }
    const lightingPassed = lightingErrors.length === 0;

    const sharpnessPassed = sharpness >= 20;

    // 4. Evaluate face visibility & centering (FaceDetector API if available, else ROI heuristic)
    let faceCenteredPassed = false;
    let faceError = '';
    let faceCoverage = roiPixels > 0 ? roiSkinPixels / roiPixels : 0;

    if ('FaceDetector' in window) {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
        const faces = await detector.detect(canvas);
        if (faces.length === 0) {
          faceError = 'No face detected. Ensure your face is clearly visible inside the oval.';
        } else if (faces.length > 1) {
          faceError = 'Multiple faces detected. Only one person should appear in frame.';
        } else {
          const box = faces[0].boundingBox;
          const boxCenterX = (box.x + box.width / 2) / w;
          const boxCenterY = (box.y + box.height / 2) / h;
          const widthRatio = box.width / w;
          const heightRatio = box.height / h;
          faceCoverage = Number((widthRatio * heightRatio).toFixed(3));

          const insideMargins =
            box.x >= w * 0.03 &&
            box.y >= h * 0.03 &&
            box.x + box.width <= w * 0.97 &&
            box.y + box.height <= h * 0.97;
          const largeEnough = widthRatio >= 0.16 && heightRatio >= 0.2;
          const centered =
            boxCenterX >= 0.3 &&
            boxCenterX <= 0.7 &&
            boxCenterY >= 0.22 &&
            boxCenterY <= 0.76;

          if (!insideMargins) {
            faceError = 'Face is partially cut off at the frame edge. Step back slightly.';
          } else if (!largeEnough) {
            faceError = 'Face is too far away. Move closer to the camera.';
          } else if (!centered) {
            faceError = 'Face is off-center. Align your face within the center oval.';
          } else {
            faceCenteredPassed = true;
          }
        }
      } catch {
        // Fall through to pixel heuristic if native FaceDetector throws on platform
      }
    }

    if (!faceError && !faceCenteredPassed) {
      const skinRatioInOval = roiPixels > 0 ? roiSkinPixels / roiPixels : 0;
      const skinCenterX = totalSkinPixels > 0 ? skinWeightedX / (totalSkinPixels * w) : 0;
      const skinCenterY = totalSkinPixels > 0 ? skinWeightedY / (totalSkinPixels * h) : 0;
      const centeredBySkin =
        skinCenterX >= 0.32 &&
        skinCenterX <= 0.68 &&
        skinCenterY >= 0.24 &&
        skinCenterY <= 0.74;

      if (skinRatioInOval < 0.14) {
        faceError = 'Face not clearly visible in the center oval. Adjust position and lighting.';
      } else if (!centeredBySkin) {
        faceError = 'Subject appears off-center. Center your face inside the oval guide.';
      } else {
        faceCenteredPassed = true;
      }
    }

    return {
      passed: lightingPassed && sharpnessPassed && faceCenteredPassed,
      lightingPassed,
      sharpnessPassed,
      faceCenteredPassed,
      errors: [
        ...lightingErrors,
        ...(sharpnessPassed ? [] : ['Image is too blurry. Hold steady and capture again.']),
        ...(faceError ? [faceError] : []),
      ],
      metrics: {
        brightness: Math.round(meanLuma),
        sharpness: Math.round(sharpness),
        centered: faceCenteredPassed,
        faceCoverage: Number(faceCoverage.toFixed(3)),
      },
    };
  }

  function compressCanvasToJpegDataUrl(sourceCanvas, maxWidth = 480, quality = 0.68) {
    const scale = sourceCanvas.width > maxWidth ? maxWidth / sourceCanvas.width : 1;
    const targetW = Math.round(sourceCanvas.width * scale);
    const targetH = Math.round(sourceCanvas.height * scale);
    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = targetH;
    out.getContext('2d').drawImage(sourceCanvas, 0, 0, targetW, targetH);
    return out.toDataURL('image/jpeg', quality);
  }

  startCamBtn.addEventListener('click', startCamera);

  captureBtn.addEventListener('click', async () => {
    if (!mediaStream || videoEl.readyState < 2) {
      showAlert(cameraFeedbackEl, 'Camera stream is not ready yet. Please wait a moment.', 'error');
      return;
    }

    const width = videoEl.videoWidth || 640;
    const height = videoEl.videoHeight || 480;
    canvasEl.width = width;
    canvasEl.height = height;
    const ctx = canvasEl.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, width, height);

    // Show captured preview before submission and stop live stream
    previewEl.src = canvasEl.toDataURL('image/jpeg', 0.85);
    previewEl.classList.remove('hidden');
    videoEl.classList.add('hidden');
    ovalEl.classList.add('hidden');
    captureBtn.classList.add('hidden');
    retakeBtn.classList.remove('hidden');
    stopCamera();

    const analysis = await analyzeCapturedFrame(canvasEl);

    qualityResultsEl.classList.remove('hidden');
    setQualityPill(
      'q-lighting',
      analysis.lightingPassed,
      analysis.lightingPassed ? `OK (${analysis.metrics.brightness})` : 'Insufficient'
    );
    setQualityPill(
      'q-sharpness',
      analysis.sharpnessPassed,
      analysis.sharpnessPassed ? `Sharp (${analysis.metrics.sharpness})` : 'Blurry'
    );
    setQualityPill(
      'q-centering',
      analysis.faceCenteredPassed,
      analysis.faceCenteredPassed ? 'Centered & Visible' : 'Adjust Position'
    );

    if (analysis.passed) {
      const compressedDataUrl = compressCanvasToJpegDataUrl(canvasEl);
      faceCheckResult = {
        status: 'PASSED',
        lightingPassed: analysis.lightingPassed,
        sharpnessPassed: analysis.sharpnessPassed,
        faceCenteredPassed: analysis.faceCenteredPassed,
        imageBase64: compressedDataUrl,
        metrics: analysis.metrics,
      };
      setFieldError('faceVerification', '');
      showAlert(
        cameraFeedbackEl,
        'All 3 image quality criteria passed. Your compressed photo is ready for private verification storage.',
        'success'
      );
    } else {
      faceCheckResult = {
        status: 'FAILED',
        lightingPassed: analysis.lightingPassed,
        sharpnessPassed: analysis.sharpnessPassed,
        faceCenteredPassed: analysis.faceCenteredPassed,
        metrics: analysis.metrics,
      };
      showAlert(cameraFeedbackEl, analysis.errors.join(' '), 'error');
    }
    updateSubmitGate();
  });

  retakeBtn.addEventListener('click', startCamera);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAllFieldErrors(form);
    showAlert(alertEl, '');

    const firstName = document.getElementById('firstName').value.trim();
    const lastName = document.getElementById('lastName').value.trim();
    const email = document.getElementById('email').value.trim().toLowerCase();
    const phoneNumber = normalizePhone(document.getElementById('phoneNumber').value);
    const cmfsCode = document.getElementById('cmfsCode').value.trim().toUpperCase();
    const officeCode = document.getElementById('officeCode').value.trim().toUpperCase();
    const designation = document.getElementById('designation').value.trim();
    const officeLocation = document.getElementById('officeLocation').value.trim();
    const password = passwordInput.value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const consent = faceConsentEl.checked;

    let hasError = false;

    if (!firstName || !/^[A-Za-z][A-Za-z\s'.-]{1,59}$/.test(firstName)) {
      setFieldError('firstName', 'Enter a valid first name (2–60 letters).');
      hasError = true;
    }
    if (!lastName || !/^[A-Za-z][A-Za-z\s'.-]{1,59}$/.test(lastName)) {
      setFieldError('lastName', 'Enter a valid last name (2–60 letters).');
      hasError = true;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setFieldError('email', 'Enter a valid Gmail/email address.');
      hasError = true;
    }
    if (!/^\d{10}$/.test(phoneNumber)) {
      setFieldError('phoneNumber', 'Enter a valid 10-digit phone number.');
      hasError = true;
    }
    if (!cmfsCode) {
      setFieldError('cmfsCode', 'CMFS Code (Demo Identifier) is required.');
      hasError = true;
    } else if (cmfsCode.length > 64) {
      setFieldError('cmfsCode', 'CMFS Code (Demo Identifier) must be 64 characters or fewer.');
      hasError = true;
    }
    if (!officeCode) {
      setFieldError('officeCode', 'Office Code is required.');
      hasError = true;
    } else if (officeCode.length > 64) {
      setFieldError('officeCode', 'Office Code must be 64 characters or fewer.');
      hasError = true;
    }
    if (!designation || designation.length < 2) {
      setFieldError('designation', 'Please enter your designation (at least 2 characters).');
      hasError = true;
    }
    if (!officeLocation || officeLocation.length < 2) {
      setFieldError('officeLocation', 'Please enter your office location (at least 2 characters).');
      hasError = true;
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/.test(password)) {
      setFieldError(
        'password',
        'Password must be 8+ characters with uppercase, lowercase, number, and special character.'
      );
      hasError = true;
    }
    if (!confirmPassword || password !== confirmPassword) {
      setFieldError('confirmPassword', 'Passwords do not match.');
      hasError = true;
    }
    if (
      !faceCheckResult ||
      faceCheckResult.status !== 'PASSED' ||
      !faceCheckResult.lightingPassed ||
      !faceCheckResult.sharpnessPassed ||
      !faceCheckResult.faceCenteredPassed
    ) {
      setFieldError('faceVerification', 'Your captured photo must pass all 3 image-quality criteria before submitting.');
      hasError = true;
    } else if (!consent) {
      setFieldError('faceVerification', 'Please confirm consent for local camera image-quality verification.');
      hasError = true;
    }

    if (hasError) {
      showAlert(alertEl, 'Please fix the highlighted validation errors before submitting.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating Account...';

    try {
      const result = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          phoneNumber,
          cmfsCode,
          officeCode,
          designation,
          officeLocation,
          password,
          confirmPassword,
          faceVerification: {
            status: 'PASSED',
            consent: true,
            imageBase64: faceCheckResult.imageBase64,
            metrics: faceCheckResult.metrics,
          },
        }),
      });

      stopCamera();
      currentPersonalCode = result.personalCode;
      currentEmailDeliveryToken = result.emailDeliveryToken;
      modalCodeInline.textContent = currentPersonalCode;
      modalCodeValue.textContent = currentPersonalCode;
      showAlert(emailDeliveryAlert, '');
      sendEmailBtn.disabled = false;
      sendEmailBtn.textContent = 'Send this to my email';
      successModal.classList.add('open');
    } catch (err) {
      if (err.fieldErrors) {
        Object.entries(err.fieldErrors).forEach(([field, msg]) => setFieldError(field, msg));
      }
      showAlert(alertEl, err.message || 'Registration failed. Please review your details.', 'error');
    } finally {
      submitBtn.textContent = 'Create Account';
      updateSubmitGate();
    }
  });

  copyCodeBtn.addEventListener('click', async () => {
    if (!currentPersonalCode) return;
    try {
      await navigator.clipboard.writeText(currentPersonalCode);
      copyCodeBtn.textContent = 'Copied!';
    } catch {
      const temp = document.createElement('textarea');
      temp.value = currentPersonalCode;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
      copyCodeBtn.textContent = 'Copied!';
    }
    setTimeout(() => {
      copyCodeBtn.textContent = 'Copy Personal Code';
    }, 2000);
  });

  sendEmailBtn.addEventListener('click', async () => {
    if (!currentEmailDeliveryToken) return;
    sendEmailBtn.disabled = true;
    sendEmailBtn.textContent = 'Sending email...';
    showAlert(emailDeliveryAlert, '');

    try {
      const data = await apiRequest('/api/auth/send-personal-code-email', {
        method: 'POST',
        body: JSON.stringify({ emailDeliveryToken: currentEmailDeliveryToken }),
      });
      showAlert(
        emailDeliveryAlert,
        data.deliveredVia === 'smtp'
          ? `${data.message} Please check your Gmail inbox (and Spam folder).`
          : `${data.message} (Local dev transport)`,
        'success'
      );
      sendEmailBtn.textContent = 'Email Sent';
    } catch (err) {
      showAlert(emailDeliveryAlert, err.message || 'Failed to send email.', 'error');
      sendEmailBtn.disabled = false;
      sendEmailBtn.textContent = 'Send this to my email';
    }
  });

  closeModalBtn.addEventListener('click', () => {
    successModal.classList.remove('open');
    window.location.href = '/index.html';
  });
});

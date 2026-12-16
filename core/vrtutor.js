/* ═══════════════════════════════════════════════════════════════════════════════════════════════
   core/vrtutor.js — THE MICROSCOPES: what each one is for, and a walkthrough of the settings
                                                                                      2026-12-16
   ═══════════════════════════════════════════════════════════════════════════════════════════════
   Søren: *"I want to use the microscopy techniques as teaching instances in Jump Academy. So we
   need to make a presentation of them there with a picture from the VR viewer and an explanation of
   what you can do with the techniques. ... In the Jump academy, there should be the option of taking
   a tutorial of the microscope, to learn the different settings. This tutorial should also be
   available in the microscope panel of the VR viewer."*

   ONE SOURCE, TWO READERS. This file is data only — no DOM, no three.js — so the same text is read
   by vr.html (drawn inside the microscope panel, each step ringing the real button) and by
   academy.html (the Learn ▸ Microscopes page, each technique with its picture from the viewer).
   Nothing here draws anything; both pages decide how to show it.

   THE KEYS are the technique keys of vr.html's TPM_TECH: epi, 1p, 2p, 3p, ls, mini, lsci, ios, oct,
   fus. A step's `tab` is a tab of the bench panel (rig/laser/obj/flt/pmt/depth/scan/stack/ana) and
   its `key` is the vrpBtn key of the control it points at, so the viewer can ring it. A step that
   names `tech` switches the technique first, so the panel in front of the learner is the right one.
                                                                                                  */
window.UJ = window.UJ || {};
UJ.vrtutor = (function(){
  "use strict";

  /* ── WHAT EACH TECHNIQUE IS FOR ─────────────────────────────────────────────────────────────
     `shot` is the caption under that technique's example frame (scopes/<k>_img.jpg) — one plane or
     a projection, how many planes, how many channels. A technique with no frame yet needs none:
     the card falls back to a general line, and hides the picture's wrapper when the file is absent. */
  var TECHS = [
    { k: "epi", name: "Epifluorescence", icon: "🔬", grp: "Fluorescence: cells, Ca²⁺ and dyes",
      one: "A lamp or LEDs, a filter cube and a camera: the whole field at once, no scanning.",
      what: "The simplest fluorescence microscope there is, and the one most people meet first. Light "
          + "from an LED or a mercury lamp is thrown through a filter cube onto the whole field, and a "
          + "camera reads the whole field back in one exposure. Nothing is scanned, so it is fast and "
          + "cheap and it shows you at once whether your labelling worked at all. The price is that "
          + "every labelled cell above and below the focal plane sends light into the picture too, so "
          + "the deeper you look the more the picture turns into a glow. Through a cranial window it is "
          + "useful for the surface vessels, for a dye bolus as it arrives, and for finding your field "
          + "before switching to a scanner.",
      tryit: ["Turn the lamp on and watch the whole field appear in one exposure — no scan line.",
              "Walk the focus down and see the picture wash out: that is out-of-focus light, not noise.",
              "Swap the filter cube and watch which label survives it."],
      sets: ["Light source (LED or mercury lamp) and its power", "Filter cube: excitation, dichroic, emission",
             "Camera exposure and gain", "Field size and binning"],
      refs: [] },

    { k: "1p", shot: "One plane 19 µm under the surface, two channels: the vessel dye in red, GCaMP in green.", name: "1P laser scanning", icon: "🔬", grp: "Fluorescence: cells, Ca²⁺ and dyes",
      one: "A blue laser scanned point by point onto PMTs, with no pinhole.",
      what: "The same excitation physics as epifluorescence — one blue photon per excited molecule — "
          + "but the light is now a focused spot dragged across the field by mirrors, and the "
          + "fluorescence is counted by photomultipliers rather than imaged onto a camera. Without a "
          + "pinhole in front of the detector it is still not optically sectioned: a confocal is this "
          + "microscope plus that pinhole. It is the right place to learn what the scanner itself does "
          + "— dwell time, pixel size, line rate, averaging — before the extra physics of two-photon "
          + "excitation is added on top.",
      tryit: ["Compare the same field with the camera (epifluorescence) and with the PMTs: the same light, read two ways.",
              "Change the pixel size and the dwell time and watch the noise and the frame rate trade against each other.",
              "Switch to 2P without touching anything else and see where the out-of-focus glow goes."],
      sets: ["Laser wavelength and power", "Scanner: galvo or resonant", "Pixels, zoom and dwell time",
             "PMT gain and offset", "Averaging"],
      refs: [] },

    { k: "2p", shot: "A maximum projection of a 20-plane stack, two channels.", name: "Two-photon microscope", icon: "🔬", grp: "Fluorescence: cells, Ca²⁺ and dyes",
      one: "A scanned infrared focus; light comes only from the focal plane. The workhorse.",
      what: "Two infrared photons arriving at the same molecule within a femtosecond excite it as one "
          + "blue photon would. Because that needs two photons at once, it happens only where the beam "
          + "is tightest — so the microscope is sectioned by the physics of excitation itself, and every "
          + "photon that comes back, scattered or not, can be counted as belonging to that one spot. "
          + "This is what almost all in-vivo calcium imaging is done with. In the viewer you can label "
          + "cells with GCaMP, put a dye in the blood, scan a plane through the real cells of the "
          + "dataset, take a z-stack, run line scans down a vessel for red-cell velocity, and watch the "
          + "signal fall off with depth as the tissue scatters the light away.",
      tryit: ["Put GCaMP in the cells, stimulate, and watch the calcium transients in the live image.",
              "Take a z-stack through the cortex and see the signal and the resolution decay with depth.",
              "Run a line scan across a capillary and count red cells going past."],
      sets: ["Laser wavelength (≈920 nm for GCaMP) and power at the sample",
             "Objective: magnification, NA, working distance, immersion",
             "Depth, and how fast you ramp the power with it", "Filters and PMT gain",
             "Zoom, pixel size, dwell time, averaging", "Z-stack: range, step, number of planes"],
      refs: [] },

    { k: "3p", shot: "A maximum projection of a 100-plane stack, two channels — the capillary bed through the depth 3P reaches.", name: "Three-photon microscope", icon: "🔬", grp: "Fluorescence: cells, Ca²⁺ and dyes",
      one: "Longer wavelength, three photons at once — through the whole cortex and into the white matter.",
      what: "Three photons instead of two, which needs a far more intense and much less frequent pulse: "
          + "a 1 MHz amplifier rather than an 80 MHz oscillator. The reward is a longer wavelength, which "
          + "the brain scatters less, and a higher order of nonlinearity, which suppresses the "
          + "out-of-focus background that eventually defeats two-photon imaging in deep tissue. It is how "
          + "people image through the whole depth of mouse cortex and into the white matter below. The "
          + "cost is heat and photodamage: the average power you may leave on the brain is the limit, "
          + "not the laser.",
      tryit: ["Go to a depth where the two-photon picture has given up, then switch to 3P at the same power.",
              "Watch the warning when the power at the surface climbs past what the tissue will take.",
              "Compare the attenuation lengths: how much deeper does the longer wavelength really get you?"],
      sets: ["Wavelength (≈1300 or 1700 nm) and pulse energy", "Average power at the surface — the damage limit",
             "Depth and power ramp", "PMT gain", "Dwell time: fewer pulses per pixel than at 2P"],
      refs: [] },

    { k: "ls", shot: "A maximum projection of a 100-plane stack, one channel \u2014 the whole cleared block at once.", name: "Light sheet", icon: "🔬", grp: "Fluorescence: cells, Ca²⁺ and dyes",
      one: "A sheet of light from the side, a camera from above — cleared or expanded blocks.",
      what: "The sample is lit by a thin sheet of light coming in from the side, and the camera looks at "
          + "the lit plane from above. Only the plane you are imaging is ever illuminated, so nothing "
          + "outside it is bleached and the whole plane is read in one exposure — orders of magnitude "
          + "faster and gentler than scanning the same volume point by point. It is the method for a "
          + "cleared or expanded block rather than for a living cortex under a window: in the viewer the "
          + "block of the dataset is imaged from the top down, through the meninges and on into the "
          + "tissue. Sheet thickness sets the axial resolution, and it trades directly against how wide "
          + "a field the sheet stays thin across.",
      tryit: ["Make the sheet thinner and watch the axial resolution improve and the usable field shrink.",
              "Image the whole block top-down and see where the meninges and the pial vessels sit.",
              "Compare the time for a volume here with the same volume taken as a two-photon z-stack."],
      sets: ["Sheet thickness and its waist", "Illumination wavelength and power", "Camera exposure",
             "Stage: which way the sample moves, and the step between planes"],
      refs: [] },

    { k: "mini", shot: "A maximum projection of an 18-plane stack, one channel, across the whole 445 \u00b5m field.", name: "MINI2P miniscope", icon: "🐭", grp: "Fluorescence: cells, Ca²⁺ and dyes",
      one: "A two-photon miniscope on the head of a freely moving mouse.",
      what: "A whole two-photon microscope made small and light enough to be carried on the head of a "
          + "mouse that is awake and walking about: a hollow-core fibre brings the pulses in, a tiny "
          + "scanner and a MEMS or ETL lens do the scanning and the focusing, and a fibre bundle takes "
          + "the fluorescence back out. You give up numerical aperture, field size and speed; you gain "
          + "the thing none of the fixed rigs can give you, which is the behaving animal. In the viewer "
          + "the mouse runs, the brain moves under the objective, and you see what motion does to a "
          + "scanned image — and what registration can and cannot repair.",
      tryit: ["Let the mouse run and watch the image shear: a scanned frame is not one instant in time.",
              "Turn motion registration on and off and compare the same transients.",
              "Move the focus with the electrically tunable lens instead of the stage."],
      sets: ["Fixed 920 nm fibre laser; power at the headpiece", "ETL focus and the depth it can reach",
             "Field of view and zoom — far smaller than the bench rig", "Motion registration",
             "Which channel the red signal comes from"],
      refs: [] },

    { k: "lsci", name: "Laser speckle", icon: "🩸", grp: "Blood flow and vessels, no dye",
      one: "Flow from how fast a laser's speckle pattern flickers — the whole window, every frame.",
      what: "Lit by a coherent laser, the tissue throws back a grainy interference pattern. Where blood "
          + "moves, the grains flicker; the faster the flow, the more the pattern blurs within one "
          + "camera exposure, and the lower the contrast. One camera, one laser, no dye and no "
          + "injection gives you a flow map of the whole cranial window at the camera's frame rate. "
          + "That speed is what makes it the tool for dynamics: the cardiac pulse travelling through the "
          + "arterial tree, vasomotion, the flow change in a single vessel during a stimulus. Pushed to "
          + "thousands of frames a second it becomes dynamic light scattering imaging, which measures "
          + "the correlation time itself and can tell ordered from unordered motion, and single from "
          + "multiple scattering — which is how you find out where the classic contrast formula is "
          + "actually valid.",
      tryit: ["Map the cardiac pulsatility and use its phase to tell arteries from veins.",
              "Slow the camera down and watch the flow map lose the pulse.",
              "Switch to DLSI and look at the scattering regime vessel by vessel."],
      sets: ["Laser, power and the polariser", "Camera frame rate and exposure",
             "The window the contrast is computed over (7 × 7 px)", "Heart rate, breathing",
             "Classic contrast, blood-flow index, pulsatility, or DLSI"],
      refs: [{ t: "Postnov et al. 2018, Biomed Opt Express 9:6388 — pulsatility mapping and vessel type", u: "https://doi.org/10.1364/BOE.9.006388" },
             { t: "Postnov et al. 2020, Sci Adv 6:eabc4628 — dynamic light scattering imaging", u: "https://doi.org/10.1126/sciadv.abc4628" }] },

    { k: "ios", name: "Intrinsic signals", icon: "🩸", grp: "Blood flow and vessels, no dye",
      one: "Haemoglobin's own absorption of green and red light: blood volume and oxygenation.",
      what: "No label at all: the contrast is haemoglobin absorbing the light you shine on it. Green "
          + "light near 530 nm is absorbed about equally by oxygenated and deoxygenated haemoglobin, so "
          + "it reports how much blood is there; red light near 630 nm is absorbed mainly by the "
          + "deoxygenated form, so the pair of wavelengths can be solved for the change in each. That is "
          + "the measurement behind intrinsic-signal optical imaging of cortical maps, and — combined "
          + "with a flow measurement — behind the oxygen-use estimates that underlie the BOLD signal. In "
          + "the viewer the visual stimulus drives the real flow model, so the haemodynamic response you "
          + "see is the same dilation that every other technique here sees, read out through absorption.",
      tryit: ["Show a visual stimulus and watch the response: a fast dip, then the big volume increase.",
              "Compare the 530 nm and 630 nm pictures: volume against deoxygenation.",
              "Turn the oxygen-use read-out on and see how flow and metabolism come apart."],
      sets: ["Which wavelengths are strobed, and in what order", "Camera exposure and binning",
             "Visual stimulus: type, duration, repeats", "Baseline window for ΔR/R",
             "Path length assumed in the Beer–Lambert conversion"],
      refs: [{ t: "Ma et al. 2016, Phil Trans R Soc B 371:20150360 — wide-field optical mapping", u: "https://doi.org/10.1098/rstb.2015.0360" },
             { t: "Dunn et al. 2005, NeuroImage 27:279 — spatial extent of oxygen metabolism and flow", u: "https://doi.org/10.1016/j.neuroimage.2005.04.024" }] },

    { k: "oct", name: "OCT", icon: "🩸", grp: "Blood flow and vessels, no dye",
      one: "Optical coherence tomography: 3D vessel maps, Doppler flow, velocimetry and red-cell flux.",
      what: "Interferometry rather than fluorescence: the light coming back from the tissue is beaten "
          + "against a reference arm, and the interference says how deep each scatterer was. One "
          + "measurement therefore gives a whole depth line, and scanning it in two directions gives a "
          + "volume — label-free, in a fraction of a second. Comparing repeated measurements of the same "
          + "voxel separates what moves from what does not, which is angiography; the phase between them "
          + "gives the axial velocity, which is Doppler OCT; and single capillaries can be watched for "
          + "the passage of individual red cells. It is the one optical method here that gives you a "
          + "three-dimensional vessel map through the whole depth of the cortex without injecting "
          + "anything.",
      tryit: ["Take an angiogram of the window and then cut it at different depths.",
              "Put a Doppler line across a diving arteriole and read the axial velocity.",
              "Park on a capillary and count the red-cell flux."],
      sets: ["Source bandwidth — it sets the axial resolution", "Objective NA — it sets the lateral resolution",
             "A-scan rate and the number of repeats per position", "Scan pattern and volume size",
             "Angiography, Doppler, velocimetry or flux"],
      refs: [{ t: "Srinivasan et al. 2010, Opt Lett 35:43 — quantitative cerebral blood flow with OCT", u: "https://doi.org/10.1364/OL.35.000043" }] },

    { k: "fus", name: "Functional ultrasound", icon: "🔊", grp: "Blood flow and vessels, no dye",
      one: "Plane waves and power Doppler: blood volume through the whole depth of the brain — and focused ultrasound that opens the blood-brain barrier.",
      what: "A linear array fires unfocused plane waves at many angles instead of one focused line at a "
          + "time, and the angled shots are summed into a single image, so a whole plane is formed in "
          + "one shot and hundreds of compound images a second are possible. Filtering a block of those "
          + "frames to throw away the slowly moving tissue leaves the blood, and the remaining power is "
          + "proportional to the blood volume in each voxel. At 15 MHz a voxel is about 100 µm across "
          + "and 400 µm thick, so it holds a whole capillary bed — fUS measures blood volume in a voxel, "
          + "never single capillaries — but it is the only technique here that reaches the whole depth "
          + "of the brain, not just the top millimetre. Inject microbubbles and localise them one at a "
          + "time over many frames and the resolution goes below the wavelength: that is ultrasound "
          + "localisation microscopy, and it is where the direction-coded vessel maps come from. A "
          + "second, low-frequency transducer with the same microbubbles in the blood can be focused to "
          + "open the blood-brain barrier for a few hours, which is how antibodies are delivered into "
          + "the brain without surgery.",
      tryit: ["Run a stimulus and watch the power-Doppler response through the whole depth.",
              "Turn ULM on and let the bubbles accumulate until the penetrating vessels separate by direction.",
              "Sonicate four spots with microbubbles and watch the barrier open and then close."],
      sets: ["Centre frequency, number of angles, pulse repetition rate", "Frames per block and how much of the SVD filter is thrown away",
             "Imaging plane, slice thickness and field of view", "Power Doppler, colour Doppler, ΔPD/PD or ULM",
             "Therapy: frequency, burst length, duty cycle, pressure, microbubble dose, number of spots"],
      refs: [{ t: "Macé et al. 2011, Nat Methods 8:662 — functional ultrasound imaging of the brain", u: "https://doi.org/10.1038/nmeth.1641" },
             { t: "Demené et al. 2015, IEEE Trans Med Imaging 34:2271 — SVD clutter filtering", u: "https://doi.org/10.1109/TMI.2015.2428634" },
             { t: "Errico et al. 2015, Nature 527:499 — ultrasound localisation microscopy", u: "https://doi.org/10.1038/nature16066" },
             { t: "Deffieux et al. 2021, Neuroscience 474:110 — fUS as a neuroscience method", u: "https://doi.org/10.1016/j.neuroscience.2021.03.005" },
             { t: "Bertolo et al. 2021, JoVE 168:e62267 — the rig, the probe and the motor stage", u: "https://doi.org/10.3791/62267" },
             { t: "Jordão et al. 2010, PLoS ONE 5:e10549 — focused ultrasound, microbubbles and antibody delivery", u: "https://doi.org/10.1371/journal.pone.0010549" }] }
  ];

  /* ── THE WALKTHROUGH ──────────────────────────────────────────────────────────────────────────
     Each step: { title, say, tech?, tab?, key?, look?, zoom? }.
       tech  switch the technique first, so the right panel is in front of the learner
       tab   the bench panel's tab to open
       key   the vrpBtn key to ring (the viewer finds its rectangle in the panel's own button list)
       look  the part of the rig to fly the VIEW to, named as its label reads -- "Back aperture",
             "Green PMT", "Scan mirrors" -- or "*" for the whole rig. (2026-12-16, Søren: "when the
             tutorial introduces underfilling the objective, go to this view so that you can see
             what is talked about".) A step with no `look` leaves the view where the learner put it.
       zoom  the share of the whole rig that view should span: 1 the whole bench, 0.2 close in.
     Nothing is ever pressed for the learner: a step points, and waits.                           */
  var PARTS = [
    { id: "basics", title: "Getting a picture", icon: "🔬",
      blurb: "From an empty panel to an image of your own cells: the technique, the objective, the laser, the detectors, the scan. About five minutes.",
      steps: [
        { title: "The microscope panel", tech: "2p",
          say: "This is a teaching model of a two-photon microscope standing at the cranial window of the mouse this dataset was cut from. Everything in the picture it makes is computed from the real cells and the real vessels in front of it — nothing is painted on. The header carries the technique, the laser, live imaging and a single acquisition; the row under it is the tabs, which is where all the settings live." },
        { title: "Which technique", tab: "rig", key: "techsel",
          say: "Start here. Ten techniques, in two families: the fluorescence methods, which need a label and show you cells, and the blood-flow methods, which use the light or sound that the blood itself scatters or absorbs and need no label at all. They all look through the same window at the same tissue, so you can switch and compare. We will stay on two-photon for now." },
        { title: "The rig itself", look: "*", zoom: 1, tab: "rig", key: "rigshow",
          say: "The Rig tab shows the real parts — laser, Pockels cell, scan mirrors, scan and tube lens, dichroic, objective — and you can take them apart and put them back. Press a part to be taken to the tab that sets it. If the beam is misaligned the picture suffers exactly as it would on a real rig." },
        { title: "The objective", look: "Back aperture", zoom: 0.3, tab: "obj", key: "obj",
          say: "The objective sets almost everything that matters: numerical aperture decides the resolution and how much light you collect back, magnification and field number decide how wide a field you can see, and the working distance decides how deep you can go before the lens hits the glass. Immersion matters too — water matches the tissue, air does not." },
        { title: "Filling the back aperture", look: "Back aperture", zoom: 0.16, tab: "obj", key: "fill",
          say: "An objective only gives you its full numerical aperture if the beam fills its back aperture. Underfill it, as people routinely do in vivo, and you keep roughly 80 % of the NA: a slightly larger focus, a little less resolution, a little more depth of field. Worth knowing before you blame the lens." },
        { title: "The laser", look: "laser (", zoom: 0.3, tab: "laser", key: "lam",
          say: "Wavelength first: about 920 nm for GCaMP and most green proteins, 1040 nm for the red ones. Then the power. Watch the number that matters, which is the power at the sample, not the power on the laser's own display — the Pockels cell, the mirrors and the glass all take their share." },
        { title: "Power, and the limit", look: "Pockels", zoom: 0.24, tab: "laser", key: "power",
          say: "More power gives more signal, right up until the tissue heats, the label bleaches or the cell is damaged. The panel warns you when the focal power passes what the tissue will take. On a real rig that warning is a dead animal a week later, so learn where the line is here." },
        { title: "Detectors", look: "Green PMT", zoom: 0.3, tab: "pmt", key: "gain",
          say: "The photomultipliers count the photons that come back. Gain is not amplification of signal alone — it amplifies the noise with it, and a saturated PMT shows a flat white blob where a bright cell was. Set the gain so that the brightest real thing in the field sits just below the top of the range, and set the offset so the background is just above zero." },
        { title: "Depth", look: "Back aperture", zoom: 0.45, tab: "depth", key: "dz",
          say: "Zero is the glia limitans, the brain's own surface; negative is above it, in the fluid and the meninges under the glass. As you go down, the tissue scatters the light away: the signal falls roughly exponentially with an attenuation length of a couple of hundred micrometres. This tab is also where you tell the microscope how to ramp the power as it descends." },
        { title: "Scanning", look: "Scan mirrors", zoom: 0.28, tab: "scan", key: "zoom",
          say: "Zoom, pixels and dwell time are one single trade-off. Zooming in puts the same number of pixels across a smaller field, so each pixel is smaller; more pixels or a longer dwell per pixel means more photons and less noise but a slower frame. A resonant scanner is fast and fixed; a galvo is slow and free. Pick the frame rate your biology needs, then spend what is left on signal." },
        { title: "Live, and one image", look: "PC: ScanImage", zoom: 0.35, tab: "scan", key: "live",
          say: "▶ Live scans continuously, which is what you want while you are hunting for a field or a cell. 📷 Acquire takes one frame of exactly the plane you are in and keeps it, which is what you want once you have found it — and that frame can be saved as a TIFF." },
        { title: "A z-stack", look: "Back aperture", zoom: 0.5, tab: "stack", key: "acq",
          say: "Set the top, the bottom and the step, and the microscope walks down and takes a plane at each depth. The step should be about half the axial resolution if the stack is to be reconstructed in 3D. The stack can be viewed as a volume, saved as a TIFF, or measured." },
        { title: "Measuring", look: "PC: ScanImage", zoom: 0.4, tab: "ana", key: "anroi",
          say: "The Analysis tab is where an image becomes a number: a region of interest and its time course, a line scan across a vessel for red-cell velocity, a point parked on a cell, a measured point-spread function. This is the step most teaching skips, and it is the one that decides whether the experiment answers anything." }
      ] },

    { id: "deeper", title: "The trade-offs", icon: "⚖️",
      blurb: "Why every setting costs something else: resolution against field, speed against noise, depth against damage. About four minutes.",
      steps: [
        { title: "Resolution is not magnification", look: "Back aperture", zoom: 0.2, tech: "2p", tab: "obj", key: "na",
          say: "Lateral resolution follows the wavelength divided by the numerical aperture; axial resolution follows the wavelength divided by the NA squared, which is why a two-photon section is always several times thicker than it is wide. Magnification only decides how much of that resolution lands on your pixels. A 40× NA 0.8 and a 16× NA 0.8 resolve the same detail." },
        { title: "Sampling", look: "Scan mirrors", zoom: 0.28, tab: "scan", key: "px",
          say: "Pixels smaller than about half the resolution buy you nothing but noise and time; pixels larger than that throw away detail the optics gave you. Set the pixel size from the resolution, not from a habit." },
        { title: "Photons are the currency", look: "Green PMT", zoom: 0.35, tab: "scan", key: "avg",
          say: "Every way of making a picture less noisy costs time: longer dwell, more averaging, more repeats. Fluorescence imaging is shot-noise limited, so the noise falls as the square root of the photons — four times the time for twice the signal-to-noise. Decide what you can afford to wait for before you start." },
        { title: "Depth costs power", look: "Back aperture", zoom: 0.45, tab: "depth", key: "dpow",
          say: "The excitation falls off exponentially on the way down and the fluorescence is scattered on the way back, so the power needed grows exponentially with depth. Ramp it, and watch the surface: the damage happens where the power is highest, which is not where you are imaging." },
        { title: "Where two-photon stops", look: "*", zoom: 1, tech: "3p", tab: "laser", key: "lam",
          say: "Eventually the out-of-focus fluorescence excited near the surface outweighs the signal from the focus, and no amount of power helps. That is the point where three-photon excitation earns its complexity: a longer wavelength that scatters less, and a higher nonlinear order that suppresses the background. Switch back and forth at a deep plane and watch it happen." },
        { title: "No label at all", look: "*", zoom: 1, tech: "lsci",
          say: "Every fluorescence method needs something to have been put into the brain. The blood-flow methods do not: speckle, intrinsic signals, OCT and ultrasound all read the blood itself. They cost you cellular resolution and give you, in return, the whole window at once, no injection, and a measurement you can repeat for hours." },
        { title: "Field, depth, speed — pick two", look: "*", zoom: 1, tech: "fus",
          say: "Set the four blood-flow methods beside each other. Speckle gives the whole window at camera speed but only the surface. Intrinsic signals give blood volume and oxygenation, averaged over a depth you can only estimate. OCT gives true three-dimensional vessels, about a millimetre down. Functional ultrasound gives the entire depth of the brain, at 100 µm voxels. No technique wins; each gives up something the others keep." }
      ] },

    { id: "others", title: "The other microscopes", icon: "🧭",
      blurb: "What changes when you switch technique: the panel, the controls and what the picture means. About five minutes.",
      steps: [
        { title: "Epifluorescence", look: "*", zoom: 1, tech: "epi",
          say: "The panel loses its scanner and gains a camera and a filter cube. One exposure, the whole field, no sectioning. Use it to see whether anything is labelled at all, to watch a dye bolus arrive, or to find your field before you start scanning." },
        { title: "Light sheet", look: "*", zoom: 1, tech: "ls",
          say: "Now the illumination comes in from the side as a thin sheet and the camera looks at the lit plane from above. Only the plane being imaged is lit, so nothing else bleaches. The sheet's thickness is the axial resolution, and it trades against the width of field over which the sheet stays thin." },
        { title: "MINI2P", look: "*", zoom: 1, tech: "mini",
          say: "The same two-photon physics on the head of a mouse that is free to walk about. Smaller aperture, smaller field, slower frames — and brain motion, which a scanned image turns into shear rather than blur. This is where you learn what registration can and cannot repair." },
        { title: "Laser speckle", look: "*", zoom: 1, tech: "lsci",
          say: "One laser, one camera, no dye. The flicker of the speckle pattern reports the flow, frame by frame, across the whole window — fast enough to see the cardiac pulse travel through the arterial tree, which is also how you tell arteries from veins without injecting anything." },
        { title: "Intrinsic signals", look: "*", zoom: 1, tech: "ios",
          say: "Green and red light, strobed, and haemoglobin's own absorption. The pair of wavelengths separates blood volume from deoxygenation, and with a flow measurement gives you oxygen use. This is the measurement underneath cortical maps and, at one remove, underneath BOLD." },
        { title: "OCT", look: "*", zoom: 1, tech: "oct",
          say: "Interference rather than fluorescence: each measurement carries a whole depth line, so a volume comes quickly and without a label. Repeats of the same voxel separate moving from static — angiography — and their phase gives velocity." },
        { title: "Functional ultrasound", look: "*", zoom: 1, tech: "fus",
          say: "Plane waves, compounded, and a clutter filter that keeps only what moves. One voxel holds a capillary bed, so this is blood volume, not single vessels — but it reaches the whole depth of the brain. Microbubbles localised one at a time push the resolution below the wavelength, and a second focused transducer with the same bubbles can open the blood-brain barrier." },
        { title: "Back to the cells", look: "*", zoom: 1, tech: "2p",
          say: "That is the whole set. The thing worth carrying away is that they are all looking at the same tissue: a dilation you cause with a stimulus shows up as a calcium transient under the two-photon, as a contrast change under the speckle camera, as a volume change in the intrinsic signal, and as power Doppler in the ultrasound. Switch between them on the same event and watch one piece of biology appear four different ways." }
      ] }
  ];

  function tech(k){ for (var i = 0; i < TECHS.length; i++) if (TECHS[i].k === k) return TECHS[i]; return null; }
  function part(id){ for (var i = 0; i < PARTS.length; i++) if (PARTS[i].id === id) return PARTS[i]; return null; }
  function groups(){
    var out = [], seen = {};
    TECHS.forEach(function(t){ if (!seen[t.grp]){ seen[t.grp] = { grp: t.grp, items: [] }; out.push(seen[t.grp]); } seen[t.grp].items.push(t); });
    return out;
  }
  function steps(){ var a = []; PARTS.forEach(function(p){ p.steps.forEach(function(s){ a.push(s); }); }); return a; }

  return { techs: TECHS, parts: PARTS, tech: tech, part: part, groups: groups, steps: steps,
           count: function(){ return steps().length; } };
})();

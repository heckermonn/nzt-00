# Resume: models and light pass (stopped 10 Dec, the Mac had to sleep)

Done and committed: Archive and Compass baked at full quality (384 samples, Metal GPU); the remodelled vial and its
materials; the page's vial shader; the stone grain; new label atlas; 22 of 61 vial pictures and the lineup.

Not done:

- **Zones still on their old bake:** atrium, alley, passage (their new geometry is in world.py and passes a test
  bake), and formulary (the other thread is remodelling it as a cabinet; bake it after that lands).
- **Vial pictures still to render (39):** PR6-C-0305, PR6-C-0306, PR6-C-0307, PR6-C-0308, PR6-C-0309, PR6-C-0310, PR6-C-0311, PR6-C-0401, PR6-C-0402, PR6-C-0403, PR6-C-0501, PR6-C-0502, PR6-C-0503, PR6-C-0504, PR6-C-0505, PR6-C-0506, PR6-C-0507, PR6-C-0508, PR6-C-0601, PR6-C-0602, PR6-C-0603, PR6-C-0604, PR6-C-0605, PR6-C-0606, PR6-C-0607, PR6-C-0701, PR6-C-0702, PR6-C-0703, PR6-C-0704, PR6-C-0705, PR6-C-0801, PR6-C-0802, PR6-C-0803, PR6-C-0804, PR6-C-0805, PR6-C-0901, PR6-C-0902, PR6-C-0903, PR6-C-0904
- The vials' panorama (`formulary_env*.webp`) after the Formulary is rebaked.
- After screenshots of the Atrium, alley and passage; the phone-size check.

On the Mac (Blender 5.2 app, Pillow in a side folder, the site's fonts as ttf):

    export PYTHONPATH=/Users/1gr8p/Projects/nzt-00/.tools/bpydeps PR6_GPU=1 PR6_FONTS=/Users/1gr8p/Projects/nzt-00/.tools/fonts
    BL="/Applications/Blender.app/Contents/MacOS/Blender -b --python-use-system-env --python"
    cd public/p4ce/v18/blender
    for z in atrium alley passage; do $BL world.py -- --zone $z --out ../assets/world --q 1 --samples 384; done
    python labels.py /Users/1gr8p/Projects/nzt-00/.tools/labels ../assets/vials/labels.webp      # only if names changed
    $BL vialshot.py -- --labels /Users/1gr8p/Projects/nzt-00/.tools/labels --out ../assets/vials --samples 256 --scale 1.5 --ids PR6-C-0305,PR6-C-0306,PR6-C-0307,PR6-C-0308,PR6-C-0309,PR6-C-0310,PR6-C-0311,PR6-C-0401,PR6-C-0402,PR6-C-0403,PR6-C-0501,PR6-C-0502,PR6-C-0503,PR6-C-0504,PR6-C-0505,PR6-C-0506,PR6-C-0507,PR6-C-0508,PR6-C-0601,PR6-C-0602,PR6-C-0603,PR6-C-0604,PR6-C-0605,PR6-C-0606,PR6-C-0607,PR6-C-0701,PR6-C-0702,PR6-C-0703,PR6-C-0704,PR6-C-0705,PR6-C-0801,PR6-C-0802,PR6-C-0803,PR6-C-0804,PR6-C-0805,PR6-C-0901,PR6-C-0902,PR6-C-0903,PR6-C-0904

Timings on the M1 Pro at 384 samples: formulary 17 min, archive 10 min, compass 5 min (while the vial renders shared
the GPU). A vial picture takes about 2.5 min shared, under 1 min alone.

After a zone is rebaked, delete files of groups that no longer exist (the manifest lists the live ones). Keep the
Mac awake during a bake (`caffeinate -i`).

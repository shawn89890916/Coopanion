These alpha-only body derivatives use the five bundled LXK v2 pose composites
from the Starry Wolf 0.2.31 repository. No private head sources were accessed.
For each 512 × 512 source sprite, retain pixels at or below the following
conservative neckline polygon's upper boundary and replace all other pixels
with cleared RGBA (0, 0, 0, 0). Lossless WebP retains the original body colors.
Idle: (0,294), (512,294)
Wave: (0,268), (195,268), (202,294), (512,294)
Walk A: (0,290), (512,290)
Walk B: (0,288), (512,288)
Jump: (0,271), (202,271), (218,293), (302,293), (324,271), (512,271)
Wide sleeve/fist exceptions on wave and jump retain hands only, not portrait.
The unrecoverable neckline overlap is covered by each new photo's head.

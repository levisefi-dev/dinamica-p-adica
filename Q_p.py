import numpy as np
import matplotlib.pyplot as plt
import matplotlib.cm as cm
import matplotlib
import matplotlib.colors as mcolors

def generate_colored_disk(p, depth, center, radius, color_func, val_range=(0.0, 1.0)):
    """
    Recursively generates a p-adic fractal disk in the complex plane.
    Returns a list of (points_array, rgba_color).
    """
    segments = []

    def recursive_fill(curr_depth, c, r, v_start, v_end):
        if curr_depth == 0:
            return

        # --- Geometric Packing ---
        # Calculate optimal packing for p-1 circles around 1 center
        sin_val = np.sin(np.pi / (p - 1))
        if sin_val < 0.5:
            factor = 1.0 / sin_val
        else:
            factor = 2.0

        r_sub = r / (factor + 1.05) # 1.05 gives a tiny aesthetic gap
        rho = r_sub * factor

        # --- Color Selection ---
        # Pick color from the middle of the current value range
        mid_val = (v_start + v_end) / 2
        rgba = color_func(mid_val)

        # --- Draw Circle ---
        # Using 100 points for smoothness at high res
        theta = np.linspace(0, 2*np.pi, 100)
        z_circle = c + r_sub * np.exp(1j * theta)
        segments.append((z_circle, rgba))

        # --- Recursion ---
        # 1. Center Sub-disk (visual depth gets first half of color range)
        recursive_fill(curr_depth - 1, c, r_sub, v_start, mid_val)

        # 2. Orbiting Sub-disks (visual variety gets second half)
        sub_step = (v_end - mid_val) / (p - 1)
        for k in range(p - 1):
            angle = 2 * np.pi * k / (p - 1)
            c_new = c + rho * np.exp(1j * angle)

            s_start = mid_val + k * sub_step
            s_end = mid_val + (k + 1) * sub_step
            recursive_fill(curr_depth - 1, c_new, r_sub, s_start, s_end)

    recursive_fill(depth, center, radius, val_range[0], val_range[1])
    return segments

def main():
    # --- Settings ---
    p = 7               # Prime number (Try 3, 5, or 7)
    depth = 7           # Fractal detail (4 is good for wallpapers)
    dpi = 300           # High resolution
    bg_color = 'black'  # The void

    # --- 1. Generate the Center Jewel (The Disk at 0) ---
    print("Generating Center Jewel...")
    # 'magma' gives that hot, glowing core look
    cmap_center = matplotlib.colormaps.get_cmap('magma')
    center_segs = generate_colored_disk(p, depth, 0j, 0.25, cmap_center)

    # --- 2. Generate the Unit Ring (The Units) ---
    print("Generating Unit Ring...")
    unit_segs_all = []
    # 'hsv' gives distinct bright colors for each residue class
    cmap_units = matplotlib.colormaps.get_cmap('hsv')

    for k in range(p - 1):
        angle = 2 * np.pi * k / (p - 1)
        c = 1.0 * np.exp(1j * angle)

        # We assign a specific slice of the rainbow to each unit
        base_hue = k / (p - 1)

        def specific_color_func(v):
            # v varies lightness/saturation for depth, hue stays constant
            return mcolors.hsv_to_rgb([base_hue, 0.8, 0.5 + 0.5*v])

        unit_segs = generate_colored_disk(p, depth, c, 0.25, specific_color_func)
        unit_segs_all.extend(unit_segs)

    # --- 3. Generate the Outer Forest (Infinity) ---
    print("Generating Infinity Forest...")
    # 'ocean' or 'viridis' gives that deep green/blue mysterious look
    cmap_inf = matplotlib.colormaps.get_cmap('ocean')

    # We generate a disk at 0, then INVERT it (z -> 1/z)
    # This turns the center structure into the outer ring structure
    temp_segs = generate_colored_disk(p, depth, 0j, 0.25, cmap_inf)
    inf_segs = []

    for z_pts, col in temp_segs:
        # Inversion
        # Filter out 0 to avoid error (though radius 0.25 implies 0 is not on boundary)
        valid = np.abs(z_pts) > 1e-9
        if np.any(valid):
            z_inv = 1.0 / z_pts[valid]
            inf_segs.append((z_inv, col))

    # --- 4. Plotting ---
    print("Drawing Wallpaper...")
    fig = plt.figure(figsize=(10, 10), facecolor=bg_color)
    ax = fig.add_axes([0, 0, 1, 1], facecolor=bg_color) # Full frame, no border

    # Helper to plot list of segments
    def plot_layer(segments, linewidth=0.5, alpha=1.0):
        for z, col in segments:
            ax.plot(z.real, z.imag, color=col, lw=linewidth, alpha=alpha)

    # Draw Layers
    plot_layer(center_segs, linewidth=0.8)
    plot_layer(unit_segs_all, linewidth=0.8)
    plot_layer(inf_segs, linewidth=0.6, alpha=0.8) # Slightly fainter outer ring

    # Aspect Ratio & Limits
    ax.set_aspect('equal')

    # Set limits to perfectly frame the outer ring
    # The inner disk was r=0.25. Inversion starts at 1/0.25 = 4.0.
    # The fractal goes outwards from 4.0. A limit of 7 or 8 usually fits p=5 well.
    limit = 7.5
    ax.set_xlim(-limit, limit)
    ax.set_ylim(-limit, limit)

    ax.axis('off')

    # Save or Show
    plt.savefig(f'padic_wallpaper_p{p}.png', dpi=dpi, facecolor=bg_color)
    plt.show()

if __name__ == "__main__":
    main()
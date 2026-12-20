use pyo3::prelude::*;
use pyo3::types::PyDict;

#[pyfunction]
#[pyo3(signature = (vectors, alpha=0.62))]
fn smooth_feature_vectors(vectors: Vec<Vec<f32>>, alpha: f32) -> Vec<Vec<f32>> {
    if vectors.is_empty() {
        return vectors;
    }
    let one_minus_alpha = 1.0_f32 - alpha;
    let mut smoothed: Vec<Vec<f32>> = Vec::with_capacity(vectors.len());
    let mut previous: Option<Vec<f32>> = None;

    for current in vectors {
        let next_vector = match &previous {
            None => current,
            Some(prev) => {
                let len = current.len().min(prev.len());
                let mut out = Vec::with_capacity(current.len());
                for i in 0..len {
                    let c = current[i];
                    let p = prev[i];
                    let carried = if c.abs() > 1e-7 { c } else { p };
                    out.push(alpha * carried + one_minus_alpha * p);
                }
                for &c in current.iter().skip(len) {
                    out.push(c);
                }
                out
            }
        };
        previous = Some(next_vector.clone());
        smoothed.push(next_vector);
    }

    smoothed
}

#[pyfunction]
#[pyo3(signature = (sequence, sequence_length=40, feature_size=126))]
fn normalize_sequence(
    sequence: Vec<Vec<f32>>,
    sequence_length: usize,
    feature_size: usize,
) -> Vec<Vec<f32>> {
    let mut frames: Vec<Vec<f32>> = if sequence.is_empty() {
        vec![vec![0.0_f32; feature_size]]
    } else {
        sequence
            .into_iter()
            .map(|row| {
                let mut fixed = vec![0.0_f32; feature_size];
                let copy_len = row.len().min(feature_size);
                fixed[..copy_len].copy_from_slice(&row[..copy_len]);
                fixed
            })
            .collect()
    };

    if frames.len() == sequence_length {
        return frames;
    }

    if frames.len() > sequence_length {
        let last_idx = (frames.len() - 1) as f64;
        let denom = (sequence_length.saturating_sub(1)).max(1) as f64;
        let mut sampled = Vec::with_capacity(sequence_length);
        for step in 0..sequence_length {
            let idx = if sequence_length == 1 {
                0
            } else {
                ((step as f64) * last_idx / denom).round() as usize
            };
            sampled.push(frames[idx.min(frames.len() - 1)].clone());
        }
        return sampled;
    }

    let last_frame = frames.pop().unwrap_or_else(|| vec![0.0_f32; feature_size]);
    frames.push(last_frame.clone());
    while frames.len() < sequence_length {
        frames.push(last_frame.clone());
    }
    frames
}

fn hand_bbox_center_area(vector: &[f32], hand_index: usize) -> Option<([f32; 2], f32)> {
    let start = hand_index * 63;
    let end = start + 63;
    if vector.len() < end {
        return None;
    }
    let slice = &vector[start..end];
    let mut nonzero_xy = 0usize;
    let mut min_x = f32::INFINITY;
    let mut min_y = f32::INFINITY;
    let mut max_x = f32::NEG_INFINITY;
    let mut max_y = f32::NEG_INFINITY;

    for chunk in slice.chunks_exact(3) {
        let x = chunk[0];
        let y = chunk[1];
        if x.abs() > 1e-7 {
            nonzero_xy += 1;
        }
        if y.abs() > 1e-7 {
            nonzero_xy += 1;
        }
        if x < min_x {
            min_x = x;
        }
        if y < min_y {
            min_y = y;
        }
        if x > max_x {
            max_x = x;
        }
        if y > max_y {
            max_y = y;
        }
    }

    if nonzero_xy < 8 {
        return None;
    }
    let dx = (max_x - min_x).max(0.0);
    let dy = (max_y - min_y).max(0.0);
    Some(([(min_x + max_x) * 0.5, (min_y + max_y) * 0.5], dx * dy))
}

#[pyfunction]
fn sequence_tracking_quality(py: Python<'_>, vectors: Vec<Vec<f32>>) -> PyResult<PyObject> {
    let dict = PyDict::new_bound(py);
    if vectors.is_empty() {
        dict.set_item("score", 0.0_f64)?;
        dict.set_item("hands_visible_ratio", 0.0_f64)?;
        dict.set_item("jitter", 1.0_f64)?;
        dict.set_item("motion", 0.0_f64)?;
        dict.set_item("tips", vec!["Show your hand clearly inside the camera frame."])?;
        return Ok(dict.into());
    }

    let mut centers: Vec<[f32; 2]> = Vec::new();
    let mut areas: Vec<f64> = Vec::new();
    let mut visible = 0usize;
    let mut two_hand_frames = 0usize;

    for vector in &vectors {
        let mut sum_cx = 0.0_f32;
        let mut sum_cy = 0.0_f32;
        let mut sum_area = 0.0_f64;
        let mut count = 0usize;
        for hand_index in 0..2 {
            if let Some(([cx, cy], area)) = hand_bbox_center_area(vector, hand_index) {
                sum_cx += cx;
                sum_cy += cy;
                sum_area += area as f64;
                count += 1;
            }
        }
        if count > 0 {
            visible += 1;
            let c = count as f32;
            centers.push([sum_cx / c, sum_cy / c]);
            areas.push(sum_area / (count as f64));
        }
        if count >= 2 {
            two_hand_frames += 1;
        }
    }

    let total_frames = vectors.len() as f64;
    let visible_ratio = (visible as f64) / total_frames;

    let (motion, jitter) = if centers.len() >= 2 {
        let mut steps = Vec::with_capacity(centers.len() - 1);
        for pair in centers.windows(2) {
            let dx = (pair[1][0] - pair[0][0]) as f64;
            let dy = (pair[1][1] - pair[0][1]) as f64;
            steps.push((dx * dx + dy * dy).sqrt());
        }
        let mean = steps.iter().sum::<f64>() / (steps.len() as f64);
        let variance = steps.iter().map(|s| (s - mean) * (s - mean)).sum::<f64>() / (steps.len() as f64);
        let std = variance.sqrt();
        ((mean / 0.08).clamp(0.0, 1.0), (std / 0.06).clamp(0.0, 1.0))
    } else {
        (0.0_f64, 1.0_f64)
    };

    let avg_area = if areas.is_empty() {
        0.0_f64
    } else {
        areas.iter().sum::<f64>() / (areas.len() as f64)
    };
    let size_score = (avg_area / 0.06).clamp(0.0, 1.0);
    let stability_score = (1.0 - jitter).max(0.0);
    let raw_score = (0.42 * visible_ratio)
        + (0.26 * size_score)
        + (0.22 * stability_score)
        + (0.10 * (motion + 0.25).min(1.0));
    let score = (raw_score * 10000.0).round() / 10000.0;

    let mut tips: Vec<&'static str> = Vec::new();
    if visible_ratio < 0.8 {
        tips.push("Keep your hand visible for the full sign motion.");
    }
    if avg_area < 0.025 {
        tips.push("Move your hand closer to the camera.");
    }
    if jitter > 0.55 {
        tips.push("Move a little smoother or improve camera FPS.");
    }
    if tips.is_empty() {
        tips.push("Tracking is stable. Continue signing naturally.");
    }

    dict.set_item("score", score)?;
    dict.set_item("hands_visible_ratio", (visible_ratio * 10000.0).round() / 10000.0)?;
    dict.set_item("two_hand_ratio", (((two_hand_frames as f64) / total_frames) * 10000.0).round() / 10000.0)?;
    dict.set_item("jitter", (jitter * 10000.0).round() / 10000.0)?;
    dict.set_item("motion", (motion * 10000.0).round() / 10000.0)?;
    dict.set_item("average_hand_area", (avg_area * 10000.0).round() / 10000.0)?;
    dict.set_item("tips", tips)?;
    Ok(dict.into())
}

#[pymodule]
fn signova_rust_engine(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(smooth_feature_vectors, m)?)?;
    m.add_function(wrap_pyfunction!(normalize_sequence, m)?)?;
    m.add_function(wrap_pyfunction!(sequence_tracking_quality, m)?)?;
    Ok(())
}

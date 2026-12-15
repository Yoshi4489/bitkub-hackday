using UnityEngine;

public sealed class VesperCabin : MonoBehaviour
{
    [SerializeField] private Transform viewpoint;
    [SerializeField] private Transform[] gears;
    [SerializeField] private Transform[] needles;
    private float throttle;
    private float steering;

    public Transform Viewpoint => viewpoint;

    public void Animate(float drive, float turn)
    {
        throttle = Mathf.MoveTowards(throttle, drive, 2.5f * Time.deltaTime);
        steering = Mathf.MoveTowards(steering, turn, 4f * Time.deltaTime);
        float step = (12f + 80f * throttle) * Time.deltaTime;
        for (int i = 0; i < gears.Length; i++)
            gears[i].Rotate(0f, 0f, i % 2 == 0 ? step : -step * 1.5f);

        needles[0].localRotation = Quaternion.Euler(0f, 0f, 112f - 224f * throttle);
        needles[1].localRotation = Quaternion.Euler(0f, 0f, 35f - 95f * throttle + 3f * Mathf.Sin(Time.time * 4f));
        needles[2].localRotation = Quaternion.Euler(0f, 0f, -80f * steering);
    }
}

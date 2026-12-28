import logo from '../../assets/media/images/logoDEF.png';

interface BrandLogoProps {
    readonly className?: string;
}

// Displays the original Wonder brand logo
export function BrandLogo({className}: BrandLogoProps) {
    return <img className={className} src={logo} alt="Wonder"/>;
}